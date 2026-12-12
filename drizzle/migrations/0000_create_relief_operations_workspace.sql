CREATE TABLE public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  owner_user_id uuid NOT NULL,
  invite_code uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.organizations TO authenticated;
GRANT ALL ON public.organizations TO service_role;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.team_members (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('owner', 'member')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, user_id)
);
GRANT SELECT ON public.team_members TO authenticated;
GRANT ALL ON public.team_members TO service_role;
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
CREATE INDEX team_members_user_id_organization_id_idx ON public.team_members (user_id, organization_id);

CREATE TABLE public.inventory_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  category text NOT NULL,
  unit text NOT NULL,
  quantity integer NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  minimum_stock integer NOT NULL DEFAULT 0 CHECK (minimum_stock >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inventory_items TO authenticated;
GRANT ALL ON public.inventory_items TO service_role;
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
CREATE INDEX inventory_items_organization_updated_idx ON public.inventory_items (organization_id, updated_at DESC);

CREATE TABLE public.deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  reference text NOT NULL,
  destination text NOT NULL,
  contents text NOT NULL,
  packages integer NOT NULL DEFAULT 1 CHECK (packages >= 0),
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'in_transit', 'delivered', 'delayed')),
  eta date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.deliveries TO authenticated;
GRANT ALL ON public.deliveries TO service_role;
ALTER TABLE public.deliveries ENABLE ROW LEVEL SECURITY;
CREATE INDEX deliveries_organization_created_idx ON public.deliveries (organization_id, created_at DESC);

CREATE TABLE public.relief_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  area text NOT NULL,
  request_type text NOT NULL,
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity >= 0),
  priority text NOT NULL DEFAULT 'routine' CHECK (priority IN ('routine', 'high', 'urgent')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'fulfilled')),
  needed_by date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.relief_requests TO authenticated;
GRANT ALL ON public.relief_requests TO service_role;
ALTER TABLE public.relief_requests ENABLE ROW LEVEL SECURITY;
CREATE INDEX relief_requests_organization_created_idx ON public.relief_requests (organization_id, created_at DESC);

CREATE TABLE public.field_sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  area text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'standby', 'closed')),
  teams_active integer NOT NULL DEFAULT 0 CHECK (teams_active >= 0),
  people_supported integer NOT NULL DEFAULT 0 CHECK (people_supported >= 0),
  stock_level text NOT NULL DEFAULT 'good' CHECK (stock_level IN ('good', 'low', 'critical')),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.field_sites TO authenticated;
GRANT ALL ON public.field_sites TO service_role;
ALTER TABLE public.field_sites ENABLE ROW LEVEL SECURITY;
CREATE INDEX field_sites_organization_updated_idx ON public.field_sites (organization_id, updated_at DESC);

CREATE OR REPLACE FUNCTION public.has_team_access(_organization_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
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
SECURITY DEFINER
SET search_path = public, auth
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

CREATE POLICY "Team members can read their organizations"
ON public.organizations FOR SELECT TO authenticated
USING ((SELECT public.has_team_access(id)));
CREATE POLICY "Owners can update their organizations"
ON public.organizations FOR UPDATE TO authenticated
USING ((SELECT public.is_team_owner(id)))
WITH CHECK ((SELECT public.is_team_owner(id)));

CREATE POLICY "Members can read their own membership and owners can read the roster"
ON public.team_members FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_team_owner(organization_id)));

CREATE POLICY "Team members can read inventory"
ON public.inventory_items FOR SELECT TO authenticated
USING ((SELECT public.has_team_access(organization_id)));
CREATE POLICY "Team members can add inventory"
ON public.inventory_items FOR INSERT TO authenticated
WITH CHECK ((SELECT public.has_team_access(organization_id)));
CREATE POLICY "Team members can update inventory"
ON public.inventory_items FOR UPDATE TO authenticated
USING ((SELECT public.has_team_access(organization_id)))
WITH CHECK ((SELECT public.has_team_access(organization_id)));
CREATE POLICY "Team members can delete inventory"
ON public.inventory_items FOR DELETE TO authenticated
USING ((SELECT public.has_team_access(organization_id)));

CREATE POLICY "Team members can read deliveries"
ON public.deliveries FOR SELECT TO authenticated
USING ((SELECT public.has_team_access(organization_id)));
CREATE POLICY "Team members can add deliveries"
ON public.deliveries FOR INSERT TO authenticated
WITH CHECK ((SELECT public.has_team_access(organization_id)));
CREATE POLICY "Team members can update deliveries"
ON public.deliveries FOR UPDATE TO authenticated
USING ((SELECT public.has_team_access(organization_id)))
WITH CHECK ((SELECT public.has_team_access(organization_id)));
CREATE POLICY "Team members can delete deliveries"
ON public.deliveries FOR DELETE TO authenticated
USING ((SELECT public.has_team_access(organization_id)));

CREATE POLICY "Team members can read relief requests"
ON public.relief_requests FOR SELECT TO authenticated
USING ((SELECT public.has_team_access(organization_id)));
CREATE POLICY "Team members can add relief requests"
ON public.relief_requests FOR INSERT TO authenticated
WITH CHECK ((SELECT public.has_team_access(organization_id)));
CREATE POLICY "Team members can update relief requests"
ON public.relief_requests FOR UPDATE TO authenticated
USING ((SELECT public.has_team_access(organization_id)))
WITH CHECK ((SELECT public.has_team_access(organization_id)));
CREATE POLICY "Team members can delete relief requests"
ON public.relief_requests FOR DELETE TO authenticated
USING ((SELECT public.has_team_access(organization_id)));

CREATE POLICY "Team members can read field sites"
ON public.field_sites FOR SELECT TO authenticated
USING ((SELECT public.has_team_access(organization_id)));
CREATE POLICY "Team members can add field sites"
ON public.field_sites FOR INSERT TO authenticated
WITH CHECK ((SELECT public.has_team_access(organization_id)));
CREATE POLICY "Team members can update field sites"
ON public.field_sites FOR UPDATE TO authenticated
USING ((SELECT public.has_team_access(organization_id)))
WITH CHECK ((SELECT public.has_team_access(organization_id)));
CREATE POLICY "Team members can delete field sites"
ON public.field_sites FOR DELETE TO authenticated
USING ((SELECT public.has_team_access(organization_id)));

CREATE OR REPLACE FUNCTION public.create_team(p_name text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_organization_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Sign in is required to create a workspace';
  END IF;
  IF p_name IS NULL OR length(btrim(p_name)) = 0 THEN
    RAISE EXCEPTION 'Workspace name cannot be empty';
  END IF;
  INSERT INTO public.organizations (name, owner_user_id)
  VALUES (btrim(p_name), v_user_id)
  RETURNING id INTO v_organization_id;
  INSERT INTO public.team_members (organization_id, user_id, role)
  VALUES (v_organization_id, v_user_id, 'owner');
  RETURN v_organization_id;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.create_team(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_team(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.join_team(p_invite_code uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_organization_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Sign in is required to join a workspace';
  END IF;
  SELECT id INTO v_organization_id
  FROM public.organizations
  WHERE invite_code = p_invite_code;
  IF v_organization_id IS NULL THEN
    RAISE EXCEPTION 'This invitation code is not valid';
  END IF;
  INSERT INTO public.team_members (organization_id, user_id, role)
  VALUES (v_organization_id, v_user_id, 'member')
  ON CONFLICT (organization_id, user_id) DO NOTHING;
  RETURN v_organization_id;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.join_team(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_team(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.rotate_team_invite(_organization_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $function$
DECLARE
  v_invite_code uuid;
BEGIN
  IF NOT public.is_team_owner(_organization_id) THEN
    RAISE EXCEPTION 'Only the workspace owner can rotate invitations';
  END IF;
  UPDATE public.organizations
  SET invite_code = gen_random_uuid()
  WHERE id = _organization_id
  RETURNING invite_code INTO v_invite_code;
  RETURN v_invite_code;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.rotate_team_invite(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rotate_team_invite(uuid) TO authenticated, service_role;