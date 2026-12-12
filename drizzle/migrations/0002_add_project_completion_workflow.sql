CREATE TABLE public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  title text NOT NULL,
  area text NOT NULL,
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active',
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT projects_title_nonempty CHECK (length(btrim(title)) > 0),
  CONSTRAINT projects_area_nonempty CHECK (length(btrim(area)) > 0),
  CONSTRAINT projects_status_valid CHECK (status IN ('active', 'completed')),
  CONSTRAINT projects_id_organization_unique UNIQUE (id, organization_id)
);
GRANT SELECT, INSERT, UPDATE ON public.projects TO authenticated;
GRANT ALL ON public.projects TO service_role;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Team members can read their projects"
  ON public.projects FOR SELECT TO authenticated
  USING ((SELECT public.has_team_access(organization_id)));
CREATE POLICY "Team admins can create projects"
  ON public.projects FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.has_team_access(organization_id))
    AND (SELECT public.is_team_owner(organization_id))
    AND created_by = (SELECT auth.uid())
  );
CREATE POLICY "Team admins can update projects"
  ON public.projects FOR UPDATE TO authenticated
  USING ((SELECT public.is_team_owner(organization_id)))
  WITH CHECK ((SELECT public.is_team_owner(organization_id)));
CREATE INDEX projects_organization_created_idx
  ON public.projects (organization_id, created_at DESC);
CREATE INDEX projects_organization_status_idx
  ON public.projects (organization_id, status);

CREATE TABLE public.project_completion_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  project_id uuid NOT NULL,
  submitted_by uuid NOT NULL,
  completion_status text NOT NULL,
  completion_notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending',
  admin_note text,
  reviewed_by uuid,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  CONSTRAINT project_completion_feedback_completion_status_valid
    CHECK (completion_status IN ('completed', 'in_progress')),
  CONSTRAINT project_completion_feedback_status_valid
    CHECK (status IN ('pending', 'approved', 'changes_requested')),
  CONSTRAINT project_completion_feedback_project_organization_fkey
    FOREIGN KEY (project_id, organization_id)
    REFERENCES public.projects(id, organization_id) ON DELETE CASCADE
);
GRANT SELECT, INSERT, UPDATE ON public.project_completion_feedback TO authenticated;
GRANT ALL ON public.project_completion_feedback TO service_role;
ALTER TABLE public.project_completion_feedback ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read own feedback and admins read team feedback"
  ON public.project_completion_feedback FOR SELECT TO authenticated
  USING (
    (SELECT public.has_team_access(organization_id))
    AND (
      submitted_by = (SELECT auth.uid())
      OR (SELECT public.is_team_owner(organization_id))
    )
  );
CREATE POLICY "Members submit their own project feedback"
  ON public.project_completion_feedback FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.has_team_access(organization_id))
    AND submitted_by = (SELECT auth.uid())
    AND status = 'pending'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.projects AS p
      WHERE p.id = project_completion_feedback.project_id
        AND p.organization_id = project_completion_feedback.organization_id
        AND p.status = 'active'
    )
  );
CREATE POLICY "Team admins review project feedback"
  ON public.project_completion_feedback FOR UPDATE TO authenticated
  USING ((SELECT public.is_team_owner(organization_id)))
  WITH CHECK (
    (SELECT public.is_team_owner(organization_id))
    AND reviewed_by = (SELECT auth.uid())
    AND reviewed_at IS NOT NULL
    AND status IN ('approved', 'changes_requested')
  );
CREATE INDEX project_feedback_organization_submitted_idx
  ON public.project_completion_feedback (organization_id, submitted_at DESC);
CREATE INDEX project_feedback_submitter_submitted_idx
  ON public.project_completion_feedback (submitted_by, submitted_at DESC);
CREATE INDEX project_feedback_project_organization_idx
  ON public.project_completion_feedback (project_id, organization_id);
CREATE UNIQUE INDEX project_feedback_one_pending_per_submitter_idx
  ON public.project_completion_feedback (project_id, submitted_by)
  WHERE status = 'pending';

CREATE OR REPLACE FUNCTION public.enforce_project_feedback_review()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.status <> 'pending' THEN
    RAISE EXCEPTION 'Only pending project feedback can be reviewed';
  END IF;
  IF NEW.status NOT IN ('approved', 'changes_requested') THEN
    RAISE EXCEPTION 'A review must approve the report or request changes';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.organization_id IS DISTINCT FROM OLD.organization_id
    OR NEW.project_id IS DISTINCT FROM OLD.project_id
    OR NEW.submitted_by IS DISTINCT FROM OLD.submitted_by
    OR NEW.completion_status IS DISTINCT FROM OLD.completion_status
    OR NEW.completion_notes IS DISTINCT FROM OLD.completion_notes
    OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN
    RAISE EXCEPTION 'Submitted project feedback cannot be edited during review';
  END IF;
  IF NEW.reviewed_by IS DISTINCT FROM (SELECT auth.uid()) OR NEW.reviewed_at IS NULL THEN
    RAISE EXCEPTION 'The signed-in team admin must be recorded as the reviewer';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_project_feedback_review() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enforce_project_feedback_review() TO authenticated, service_role;
CREATE TRIGGER enforce_project_feedback_review_before_update
  BEFORE UPDATE ON public.project_completion_feedback
  FOR EACH ROW EXECUTE FUNCTION public.enforce_project_feedback_review();

CREATE OR REPLACE FUNCTION public.mark_project_completed_after_approval()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status = 'approved' AND NEW.completion_status = 'completed' THEN
    UPDATE public.projects
    SET status = 'completed'
    WHERE id = NEW.project_id
      AND organization_id = NEW.organization_id
      AND status = 'active';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.mark_project_completed_after_approval() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_project_completed_after_approval() TO authenticated, service_role;
CREATE TRIGGER mark_project_completed_after_approval_trigger
  AFTER UPDATE ON public.project_completion_feedback
  FOR EACH ROW EXECUTE FUNCTION public.mark_project_completed_after_approval();

CREATE OR REPLACE FUNCTION public.create_organization_with_examples(_name text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_organization_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Sign in before creating a workspace';
  END IF;
  IF _name IS NULL OR length(btrim(_name)) = 0 THEN
    RAISE EXCEPTION 'Enter a workspace name';
  END IF;

  INSERT INTO public.organizations (name, owner_user_id)
  VALUES (btrim(_name), v_user_id)
  RETURNING id INTO v_organization_id;

  INSERT INTO public.inventory_items (organization_id, name, category, unit, quantity, minimum_stock) VALUES
    (v_organization_id, 'Water containers', 'Food & water', 'pallets', 6, 8),
    (v_organization_id, 'Emergency blankets', 'Shelter', 'cartons', 72, 30),
    (v_organization_id, 'First-aid kits', 'Medical', 'cases', 18, 24),
    (v_organization_id, 'Family hygiene kits', 'Hygiene', 'kits', 42, 20),
    (v_organization_id, 'Water purification tablets', 'Food & water', 'cases', 24, 12);

  INSERT INTO public.deliveries (organization_id, reference, destination, contents, packages, status, eta) VALUES
    (v_organization_id, 'HR-204', 'North Ward', 'Water containers and purification tablets', 14, 'in_transit', current_date + 1),
    (v_organization_id, 'HR-205', 'Riverside', 'Emergency blankets', 8, 'planned', current_date + 3),
    (v_organization_id, 'HR-203', 'East Ward', 'First-aid kits and hygiene kits', 11, 'delayed', current_date),
    (v_organization_id, 'HR-202', 'Central Hub', 'Water purification tablets', 5, 'delivered', current_date - 1);

  INSERT INTO public.relief_requests (organization_id, area, request_type, quantity, priority, status, needed_by) VALUES
    (v_organization_id, 'North Ward', 'Safe drinking water', 240, 'urgent', 'open', current_date + 1),
    (v_organization_id, 'Riverside', 'Temporary shelter kits', 85, 'high', 'in_progress', current_date + 2),
    (v_organization_id, 'East Ward', 'Hygiene kits', 60, 'routine', 'open', current_date + 5),
    (v_organization_id, 'South Ward', 'First-aid supplies', 32, 'high', 'fulfilled', current_date - 1);

  INSERT INTO public.field_sites (organization_id, name, area, status, teams_active, people_supported, stock_level) VALUES
    (v_organization_id, 'North Distribution Point', 'North Ward', 'active', 3, 420, 'low'),
    (v_organization_id, 'Riverside Community Hub', 'Riverside', 'active', 2, 285, 'good'),
    (v_organization_id, 'East Ward Clinic', 'East Ward', 'standby', 1, 160, 'critical');

  RETURN v_organization_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_organization_with_examples(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_organization_with_examples(text) TO authenticated, service_role;