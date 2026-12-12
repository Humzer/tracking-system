ALTER TABLE public.team_members ADD COLUMN invite_code uuid;
GRANT INSERT ON public.organizations TO authenticated;
GRANT INSERT ON public.team_members TO authenticated;

DROP POLICY "Owners can update their organizations" ON public.organizations;
DROP POLICY "Members can read their own membership and owners can read the roster" ON public.team_members;

CREATE OR REPLACE FUNCTION public.has_team_access(_organization_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.team_members AS member
    WHERE member.organization_id = _organization_id
      AND member.user_id = auth.uid()
  );
$function$;
REVOKE EXECUTE ON FUNCTION public.has_team_access(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_team_access(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_team_owner(_organization_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.team_members AS member
    WHERE member.organization_id = _organization_id
      AND member.user_id = auth.uid()
      AND member.role = 'owner'
  );
$function$;
REVOKE EXECUTE ON FUNCTION public.is_team_owner(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_team_owner(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.provision_team_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  INSERT INTO public.team_members (organization_id, user_id, role, invite_code)
  VALUES (NEW.id, NEW.owner_user_id, 'owner', NULL);
  RETURN NEW;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.provision_team_owner() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER organizations_provision_owner
AFTER INSERT ON public.organizations
FOR EACH ROW EXECUTE FUNCTION public.provision_team_owner();

CREATE OR REPLACE FUNCTION public.validate_team_invitation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  IF NEW.role = 'owner' THEN
    IF NEW.invite_code IS NOT NULL THEN
      RAISE EXCEPTION 'Owner membership cannot use an invitation code';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.role <> 'member' OR NEW.invite_code IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.organizations AS organization
    WHERE organization.id = NEW.organization_id
      AND organization.invite_code = NEW.invite_code
  ) THEN
    RAISE EXCEPTION 'A valid workspace invitation is required';
  END IF;
  NEW.invite_code := NULL;
  RETURN NEW;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.validate_team_invitation() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER team_members_validate_invitation
BEFORE INSERT ON public.team_members
FOR EACH ROW EXECUTE FUNCTION public.validate_team_invitation();

CREATE POLICY "Owners can update their organizations"
ON public.organizations FOR UPDATE TO authenticated
USING (owner_user_id = (SELECT auth.uid()))
WITH CHECK (owner_user_id = (SELECT auth.uid()));
CREATE POLICY "Users can create their own organizations"
ON public.organizations FOR INSERT TO authenticated
WITH CHECK (owner_user_id = (SELECT auth.uid()));

CREATE POLICY "Members can read their own membership"
ON public.team_members FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Users can join with an invitation"
ON public.team_members FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()) AND role = 'member');

DROP FUNCTION public.create_team(text);
DROP FUNCTION public.join_team(uuid);
DROP FUNCTION public.rotate_team_invite(uuid);