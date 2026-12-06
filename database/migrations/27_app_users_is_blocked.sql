-- database/migrations/27_app_users_is_blocked.sql
-- Wave 3: Add is_blocked BOOLEAN NOT NULL DEFAULT false to public.app_users
-- and extend trg_audit_app_users + app_users_aiu_audit trigger to log block/unblock changes.

ALTER TABLE public.app_users
  ADD COLUMN IF NOT EXISTS is_blocked BOOLEAN NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.trg_audit_app_users()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
    v_old jsonb := '{}'::jsonb;
    v_new jsonb := '{}'::jsonb;
    v_actor text;
BEGIN
    v_actor := COALESCE(
        NULLIF(current_setting('app.username', true), ''),
        NULLIF(current_setting('app.actor_id', true), ''),
        NULLIF(auth.jwt() ->> 'email', ''),
        NULLIF(auth.uid()::text, ''),
        audit_user()
    );

    IF TG_OP = 'UPDATE' THEN
        IF OLD.role IS DISTINCT FROM NEW.role THEN
            v_old := v_old || jsonb_build_object('role', OLD.role);
            v_new := v_new || jsonb_build_object('role', NEW.role);
        END IF;

        IF OLD.full_name IS DISTINCT FROM NEW.full_name THEN
            v_old := v_old || jsonb_build_object('full_name', OLD.full_name);
            v_new := v_new || jsonb_build_object('full_name', NEW.full_name);
        END IF;

        IF (to_jsonb(OLD) ? 'empno') AND (to_jsonb(OLD)->>'empno') IS DISTINCT FROM (to_jsonb(NEW)->>'empno') THEN
            v_old := v_old || jsonb_build_object('empno', to_jsonb(OLD)->>'empno');
            v_new := v_new || jsonb_build_object('empno', to_jsonb(NEW)->>'empno');
        END IF;

        IF (to_jsonb(OLD) ? 'is_blocked') AND ((to_jsonb(OLD)->>'is_blocked')::boolean) IS DISTINCT FROM ((to_jsonb(NEW)->>'is_blocked')::boolean) THEN
            v_old := v_old || jsonb_build_object('is_blocked', (to_jsonb(OLD)->>'is_blocked')::boolean);
            v_new := v_new || jsonb_build_object('is_blocked', (to_jsonb(NEW)->>'is_blocked')::boolean);
        END IF;

        IF (to_jsonb(OLD) ? 'must_change_password') AND (to_jsonb(OLD)->>'must_change_password') IS DISTINCT FROM (to_jsonb(NEW)->>'must_change_password') THEN
            v_old := v_old || jsonb_build_object('must_change_password', (to_jsonb(OLD)->>'must_change_password')::boolean);
            v_new := v_new || jsonb_build_object('must_change_password', (to_jsonb(NEW)->>'must_change_password')::boolean);
        END IF;

        IF (to_jsonb(OLD) ? 'status') AND (to_jsonb(OLD)->>'status') IS DISTINCT FROM (to_jsonb(NEW)->>'status') THEN
            v_old := v_old || jsonb_build_object('status', to_jsonb(OLD)->>'status');
            v_new := v_new || jsonb_build_object('status', to_jsonb(NEW)->>'status');
        END IF;

        IF v_new = '{}'::jsonb THEN
            RETURN NEW;
        END IF;

        INSERT INTO public.audit_log (
            table_name,
            action,
            record_key,
            old_values,
            new_values,
            action_by,
            action_at
        ) VALUES (
            'app_users',
            'EDIT',
            NEW.id::text,
            v_old,
            v_new,
            v_actor,
            now()
        );
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS app_users_aiu_audit ON public.app_users;

CREATE TRIGGER app_users_aiu_audit
AFTER UPDATE ON public.app_users
FOR EACH ROW
WHEN (
  (OLD.role IS DISTINCT FROM NEW.role) OR
  (OLD.full_name IS DISTINCT FROM NEW.full_name) OR
  ((OLD.empno)::text IS DISTINCT FROM (NEW.empno)::text) OR
  (OLD.is_blocked IS DISTINCT FROM NEW.is_blocked)
)
EXECUTE FUNCTION public.trg_audit_app_users();
