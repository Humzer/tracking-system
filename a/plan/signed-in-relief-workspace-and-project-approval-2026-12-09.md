# Signed-in Relief Workspace and Project Approval

## Goal
Replace the visitor-only sample workspace with a real, login-gated organization workspace. Give workspace owners an admin dashboard and joined members an employee dashboard. Employees can report project completion; reports remain pending until an admin approves or requests changes.

## Implementation
- Remove the sign-in screen’s sample-workspace entry and all browser-only sample records/actions. Keep the existing sign-in, create-workspace, and join-workspace flows; live records stay persistent and organization-scoped.
- Treat the organization owner as the admin and invited team members as employees. Show different dashboard summaries and workspace navigation for each role; continue enforcing permissions in the database, not only in the interface.
- Add a dedicated Projects area with admin project creation and a real organization-scoped project list.
- Add employee completion feedback tied to a project, with pending, approved, and changes-requested states. Employees see their submissions and admin notes; admins get a review queue and can approve or request changes.
- Add database tables, explicit grants, and row-level policies so only workspace members can read their organization’s records, only admins can create projects or review feedback, and employees can submit only their own feedback.
- Keep assistance requests anonymous and avoid adding staff profile fields. Do not copy fictional sample records into real workspaces unless the user chooses that option.
- Add focused validation/permission-flow tests, update project notes and roadmap, then verify the signed-in flow and both role views.

## Technical details
Use existing `organizations.owner_user_id` and `team_members` roles for the UI role distinction. Create separate project and completion-feedback records linked to the organization; enforce access with database membership and owner checks. Keep the root route as the app entry point and preserve existing authentication behavior.

## Open choice
The user is choosing whether new real workspaces should start empty or include the fictional sample records. Use an empty workspace until they answer; do not seed sample data as part of this plan by default.
