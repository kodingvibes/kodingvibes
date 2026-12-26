-- =====================================================
-- EMAILS PRIVADOS + CIERRE DEL FLUJO DE SOLICITUDES
-- =====================================================
-- APLICAR DESPUÉS de desplegar la versión de la app que acompaña a esta
-- migración. La versión anterior pide users.email en el feed, los posts y los
-- comentarios, y con esto aplicado esas consultas fallan por permisos.

BEGIN;

-- Hasta ahora cualquiera, sin sesión, podía descargar el email de todos los
-- usuarios con la anon key. Los admins los consultan con admin_search_users().
REVOKE SELECT ON public.users FROM anon, authenticated;
GRANT SELECT (id, name, username, avatar_url, banner_url, is_admin,
              email_notifications, created_at, updated_at)
    ON public.users TO anon, authenticated;

-- Los canales se crean con create_group(). Las solicitudes que ya estaban
-- pendientes se siguen pudiendo revisar desde el panel de admin.
DROP POLICY IF EXISTS "Users can create requests" ON public.group_creation_requests;

COMMIT;
