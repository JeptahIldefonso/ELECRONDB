-- database/migrations/27_app_users_is_blocked.down.sql
-- Reverts Migration 27 back to Stage 4 trigger state.

DROP TRIGGER IF EXISTS app_users_aiu_audit ON public.app_users;

CREATE TRIGGER app_users_aiu_audit
AFTER UPDATE ON public.app_users
FOR EACH ROW
WHEN (
  (OLD.role IS DISTINCT FROM NEW.role) OR
  (OLD.full_name IS DISTINCT FROM NEW.full_name) OR
  (OLD.empno IS DISTINCT FROM NEW.empno)
)
EXECUTE FUNCTION public.trg_audit_app_users();

ALTER TABLE public.app_users
  DROP COLUMN IF EXISTS is_blocked;
