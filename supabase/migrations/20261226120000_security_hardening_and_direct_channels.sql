-- =====================================================
-- ENDURECIMIENTO DE SEGURIDAD + CREACIÓN DIRECTA DE CANALES
-- =====================================================
-- Compatible con la versión de la app anterior a este cambio: se puede (y
-- conviene) aplicar ANTES de desplegar. La parte que sí necesita la app nueva
-- está en 20261226130000_restrict_user_emails.sql.
--
-- Resumen de lo que corrige:
--   * Cualquier usuario podía ponerse is_admin = true en su propia fila.
--   * ban/unban/aprobar/rechazar confiaban en el admin_id que enviaba el
--     cliente (y eran ejecutables por anónimos).
--   * Cualquiera podía entrar en un canal, incluso privado, con role = 'admin'.
--   * Los posts y comentarios de canales privados eran públicos.
--   * post_creation_type no se aplicaba: quedaba viva una política anterior
--     más permisiva y las políticas permisivas se combinan con OR.
--   * vote_count, is_bot_post y otros campos internos eran editables.
--   * Los bans no impedían publicar.
--   * Cualquiera podía crear notificaciones falsas o borrar imágenes ajenas.
--   * El borrado lógico de posts fallaba siempre desde la app.
--   * member_count / post_count / event_count no se actualizaban.
--
-- IMPORTANTE para migraciones futuras: users, groups, posts y comments usan
-- permisos por columna. Si se agrega una columna que el navegador deba
-- escribir, hay que añadirla también al GRANT correspondiente.

BEGIN;

-- 20260511174029_add_video_url_to_posts.sql quedó vacío en el repo.
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS video_url TEXT;

-- =====================================================
-- 1. FUNCIONES AUXILIARES
-- =====================================================
-- SECURITY DEFINER para que las políticas puedan consultarlas sin recursión.
-- Solo responden sobre el usuario de la sesión.

CREATE OR REPLACE FUNCTION public.is_site_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.users WHERE id = auth.uid() AND is_admin = true
    );
$$;

CREATE OR REPLACE FUNCTION public.is_group_member(p_group_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.group_members
        WHERE group_id = p_group_id AND user_id = auth.uid()
    ) OR EXISTS (
        SELECT 1 FROM public.groups
        WHERE id = p_group_id AND created_by = auth.uid()
    );
$$;

-- Rol del usuario actual en el canal; el creador siempre cuenta como admin.
CREATE OR REPLACE FUNCTION public.current_group_role(p_group_id UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT CASE
        WHEN EXISTS (
            SELECT 1 FROM public.groups
            WHERE id = p_group_id AND created_by = auth.uid()
        ) THEN 'admin'
        ELSE (
            SELECT role FROM public.group_members
            WHERE group_id = p_group_id AND user_id = auth.uid()
        )
    END;
$$;

CREATE OR REPLACE FUNCTION public.is_group_creator(p_group_id UUID, p_user_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.groups WHERE id = p_group_id AND created_by = p_user_id
    );
$$;

CREATE OR REPLACE FUNCTION public.is_user_banned(check_user_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.user_bans
        WHERE user_id = check_user_id
          AND is_active = true
          AND (ban_type = 'permanent' OR expires_at > now())
    );
$$;

-- =====================================================
-- 2. USERS: el usuario solo edita su perfil, nunca sus privilegios
-- =====================================================
REVOKE INSERT, UPDATE, DELETE ON public.users FROM anon, authenticated;
GRANT UPDATE (name, username, avatar_url, banner_url, email_notifications, updated_at)
    ON public.users TO authenticated;

DROP POLICY IF EXISTS "Users can update own profile" ON public.users;
CREATE POLICY "Users can update own profile" ON public.users
    FOR UPDATE TO authenticated
    USING ((SELECT auth.uid()) = id)
    WITH CHECK ((SELECT auth.uid()) = id);

-- =====================================================
-- 3. GROUPS
-- =====================================================
-- El creador y los miembros ven su canal privado (antes no lo veía nadie).
DROP POLICY IF EXISTS "groups_select_policy" ON public.groups;
CREATE POLICY "groups_select_policy" ON public.groups
    FOR SELECT
    USING (
        (is_active = true AND is_public = true)
        OR (is_active = true AND public.is_group_member(id))
        OR (SELECT public.is_site_admin())
    );

REVOKE UPDATE ON public.groups FROM anon, authenticated;
GRANT UPDATE (name, description, color, icon_url, banner_url, post_creation_type, updated_at)
    ON public.groups TO authenticated;

DROP POLICY IF EXISTS "groups_update_policy" ON public.groups;
CREATE POLICY "groups_update_policy" ON public.groups
    FOR UPDATE TO authenticated
    USING (created_by = (SELECT auth.uid()) OR (SELECT public.is_site_admin()))
    WITH CHECK (created_by = (SELECT auth.uid()) OR (SELECT public.is_site_admin()));

-- =====================================================
-- 4. GROUP_MEMBERS
-- =====================================================
DROP POLICY IF EXISTS "group_members_select_public" ON public.group_members;
DROP POLICY IF EXISTS "group_members_select_visible" ON public.group_members;
CREATE POLICY "group_members_select_visible" ON public.group_members
    FOR SELECT
    USING (
        user_id = (SELECT auth.uid())
        OR EXISTS (
            SELECT 1 FROM public.groups g
            WHERE g.id = group_members.group_id AND g.is_public = true
        )
        OR public.is_group_member(group_id)
        OR (SELECT public.is_site_admin())
    );

-- Unirse: solo a canales públicos y solo como miembro raso. A los privados se
-- entra por invitación (add_group_member).
DROP POLICY IF EXISTS "group_members_insert_self" ON public.group_members;
CREATE POLICY "group_members_insert_self" ON public.group_members
    FOR INSERT TO authenticated
    WITH CHECK (
        user_id = (SELECT auth.uid())
        AND role = 'member'
        AND EXISTS (
            SELECT 1 FROM public.groups g
            WHERE g.id = group_members.group_id
              AND g.is_active = true
              AND (g.is_public = true OR g.created_by = (SELECT auth.uid()))
        )
    );

-- Permitía que cada uno se cambiara su propio rol.
DROP POLICY IF EXISTS "group_members_update_self" ON public.group_members;

REVOKE UPDATE ON public.group_members FROM anon, authenticated;
GRANT UPDATE (role) ON public.group_members TO authenticated;

-- Un moderador puede expulsar miembros, pero no a otros moderadores ni admins.
-- Va con funciones y no con un subquery sobre group_members: eso último hace
-- que Postgres detecte recursión infinita y bloquee todos los DELETE.
DROP POLICY IF EXISTS "group_moderators_can_remove_members" ON public.group_members;
CREATE POLICY "group_moderators_can_remove_members" ON public.group_members
    FOR DELETE TO authenticated
    USING (
        NOT public.is_group_creator(group_id, user_id)
        AND (
            public.current_group_role(group_id) = 'admin'
            OR (public.current_group_role(group_id) = 'moderator' AND role = 'member')
        )
    );

-- =====================================================
-- 5. POSTS
-- =====================================================
-- El parámetro se llama igual que group_members.group_id, lo que hacía fallar
-- la función con "column reference is ambiguous" en canales restringidos.
CREATE OR REPLACE FUNCTION public.can_create_post_in_group(group_id UUID)
RETURNS BOOLEAN AS $$
DECLARE
    v_group RECORD;
    v_role VARCHAR(20);
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN false;
    END IF;

    IF can_create_post_in_group.group_id IS NULL THEN
        RETURN true;
    END IF;

    SELECT g.is_active, g.created_by, g.post_creation_type
    INTO v_group
    FROM public.groups g
    WHERE g.id = can_create_post_in_group.group_id;

    IF NOT FOUND OR v_group.is_active IS NOT TRUE THEN
        RETURN false;
    END IF;

    IF v_group.created_by = auth.uid() OR public.is_site_admin() THEN
        RETURN true;
    END IF;

    SELECT gm.role INTO v_role
    FROM public.group_members gm
    WHERE gm.group_id = can_create_post_in_group.group_id
      AND gm.user_id = auth.uid();

    CASE COALESCE(v_group.post_creation_type, 'anyone')
        WHEN 'anyone' THEN
            RETURN v_role IS NOT NULL;
        WHEN 'moderators_admins' THEN
            RETURN COALESCE(v_role IN ('moderator', 'admin'), false);
        WHEN 'admins_only' THEN
            RETURN COALESCE(v_role = 'admin', false);
        ELSE
            RETURN false;
    END CASE;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '';

DROP POLICY IF EXISTS "posts_select_policy" ON public.posts;
-- Estas dos existían en producción sin estar en el repo. Con USING (true)
-- anulaban cualquier otra política: borradores, posts eliminados y contenido de
-- canales privados eran legibles por cualquiera.
DROP POLICY IF EXISTS "Anyone can read posts" ON public.posts;
DROP POLICY IF EXISTS "Anyone can read comments" ON public.comments;

DROP POLICY IF EXISTS "Users can view non-deleted posts" ON public.posts;
CREATE POLICY "posts_select_policy" ON public.posts
    FOR SELECT
    USING (
        -- El autor y los admins también ven lo eliminado: sin esto Postgres
        -- rechaza el propio UPDATE que marca is_deleted = true.
        (SELECT auth.uid()) = user_id
        OR (SELECT public.is_site_admin())
        OR (
            is_deleted = false
            AND status = 'published'
            AND (
                group_id IS NULL
                OR EXISTS (
                    SELECT 1 FROM public.groups g
                    WHERE g.id = posts.group_id AND g.is_public = true
                )
                OR public.is_group_member(group_id)
            )
        )
    );

DROP POLICY IF EXISTS "posts_insert_policy" ON public.posts;
DROP POLICY IF EXISTS "Authenticated users can create posts" ON public.posts;
DROP POLICY IF EXISTS "Users can create posts in groups based on post_creation_type" ON public.posts;
CREATE POLICY "posts_insert_policy" ON public.posts
    FOR INSERT TO authenticated
    WITH CHECK (
        (SELECT auth.uid()) = user_id
        AND public.can_create_post_in_group(group_id)
    );

DROP POLICY IF EXISTS "Users can soft delete own posts" ON public.posts;
DROP POLICY IF EXISTS "Users can update own posts or admins can update any post" ON public.posts;
CREATE POLICY "Users can update own posts or admins can update any post" ON public.posts
    FOR UPDATE TO authenticated
    USING ((SELECT auth.uid()) = user_id OR (SELECT public.is_site_admin()))
    WITH CHECK ((SELECT auth.uid()) = user_id OR (SELECT public.is_site_admin()));

REVOKE INSERT, UPDATE, DELETE ON public.posts FROM anon, authenticated;
GRANT INSERT (title, content, image_url, video_url, tags, user_id, group_id, status)
    ON public.posts TO authenticated;
GRANT UPDATE (title, content, image_url, video_url, tags, group_id, status,
              is_deleted, deleted_at, edited_at, updated_at)
    ON public.posts TO authenticated;

-- Reglas que dependen de comparar la fila vieja con la nueva. Es SECURITY
-- INVOKER a propósito: current_user distingue una escritura del navegador de
-- la que hacen los triggers, los RPC o la service role, que quedan exentas.
CREATE OR REPLACE FUNCTION public.guard_post_update()
RETURNS TRIGGER AS $$
BEGIN
    -- Un borrador antiguo salía con su fecha original: enterrado en el feed y
    -- con la ventana de edición ya vencida.
    IF OLD.status = 'draft' AND NEW.status = 'published' THEN
        NEW.created_at := now();
    END IF;

    IF current_user NOT IN ('anon', 'authenticated') OR public.is_site_admin() THEN
        RETURN NEW;
    END IF;

    -- Volver a borrador y republicar reiniciaría la fecha y la ventana.
    IF OLD.status = 'published' AND NEW.status = 'draft' THEN
        RAISE EXCEPTION 'Un post publicado no puede volver a ser borrador'
            USING ERRCODE = '42501';
    END IF;

    -- El autor ve sus posts eliminados, pero no puede deshacer una moderación.
    IF OLD.is_deleted AND NOT NEW.is_deleted THEN
        RAISE EXCEPTION 'Un post eliminado no se puede restaurar'
            USING ERRCODE = '42501';
    END IF;

    -- Publicar un borrador exige el mismo permiso que crear el post.
    IF (NEW.group_id IS DISTINCT FROM OLD.group_id
        OR (OLD.status = 'draft' AND NEW.status = 'published'))
       AND NOT public.can_create_post_in_group(NEW.group_id) THEN
        RAISE EXCEPTION 'No tienes permisos para publicar en este canal'
            USING ERRCODE = '42501';
    END IF;

    -- Misma ventana de 15 minutos que aplica la interfaz.
    IF OLD.status = 'published'
       AND now() - OLD.created_at > interval '15 minutes'
       AND (NEW.title, NEW.content, NEW.image_url, NEW.video_url, NEW.tags, NEW.group_id, NEW.status)
           IS DISTINCT FROM
           (OLD.title, OLD.content, OLD.image_url, OLD.video_url, OLD.tags, OLD.group_id, OLD.status) THEN
        RAISE EXCEPTION 'El tiempo de edición ha expirado'
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

DROP TRIGGER IF EXISTS trigger_guard_post_update ON public.posts;
CREATE TRIGGER trigger_guard_post_update
    BEFORE UPDATE ON public.posts
    FOR EACH ROW EXECUTE FUNCTION public.guard_post_update();

-- =====================================================
-- 6. COMENTARIOS Y VOTOS
-- =====================================================
-- El EXISTS sobre posts se evalúa con las políticas de posts, así que hereda
-- la privacidad del canal.
DROP POLICY IF EXISTS "Users can view non-deleted comments" ON public.comments;
CREATE POLICY "Users can view non-deleted comments" ON public.comments
    FOR SELECT
    USING (
        (SELECT auth.uid()) = user_id
        OR (SELECT public.is_site_admin())
        OR (
            is_deleted = false
            AND EXISTS (SELECT 1 FROM public.posts p WHERE p.id = comments.post_id)
        )
    );

DROP POLICY IF EXISTS "Authenticated users can create comments" ON public.comments;
CREATE POLICY "Authenticated users can create comments" ON public.comments
    FOR INSERT TO authenticated
    WITH CHECK (
        (SELECT auth.uid()) = user_id
        AND EXISTS (SELECT 1 FROM public.posts p WHERE p.id = comments.post_id AND p.is_deleted = false)
    );

REVOKE INSERT, UPDATE, DELETE ON public.comments FROM anon, authenticated;
GRANT INSERT (post_id, user_id, parent_id, content) ON public.comments TO authenticated;
GRANT UPDATE (content, is_deleted, deleted_at, updated_at) ON public.comments TO authenticated;

DROP POLICY IF EXISTS "Authenticated users can create votes" ON public.votes;
CREATE POLICY "Authenticated users can create votes" ON public.votes
    FOR INSERT TO authenticated
    WITH CHECK (
        (SELECT auth.uid()) = user_id
        AND EXISTS (SELECT 1 FROM public.posts p WHERE p.id = votes.post_id)
    );

DROP POLICY IF EXISTS "Authenticated users can create comment votes" ON public.comment_votes;
CREATE POLICY "Authenticated users can create comment votes" ON public.comment_votes
    FOR INSERT TO authenticated
    WITH CHECK (
        (SELECT auth.uid()) = user_id
        AND EXISTS (SELECT 1 FROM public.comments c WHERE c.id = comment_votes.comment_id)
    );

-- Mover un voto de un post a otro dejaba el +1 en el primero: repitiéndolo se
-- inflaba cualquier post sin límite. Ahora se descuenta del post de origen.
CREATE OR REPLACE FUNCTION public.update_vote_count()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        UPDATE public.posts SET vote_count = vote_count - OLD.value WHERE id = OLD.post_id;
    END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        UPDATE public.posts SET vote_count = vote_count + NEW.value WHERE id = NEW.post_id;
        RETURN NEW;
    END IF;
    RETURN OLD;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.update_comment_vote_count()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        UPDATE public.comments SET vote_count = vote_count - OLD.value WHERE id = OLD.comment_id;
    END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        UPDATE public.comments SET vote_count = vote_count + NEW.value WHERE id = NEW.comment_id;
        RETURN NEW;
    END IF;
    RETURN OLD;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- =====================================================
-- 7. LOS BANS SE APLICAN DE VERDAD
-- =====================================================
-- Como trigger y no como política, para cubrir también la API de bots, que usa
-- la service role y no pasa por RLS.
CREATE OR REPLACE FUNCTION public.reject_banned_author()
RETURNS TRIGGER AS $$
BEGIN
    IF public.is_user_banned(NEW.user_id) THEN
        RAISE EXCEPTION 'Tu cuenta está suspendida'
            USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS trigger_reject_banned_author ON public.posts;
CREATE TRIGGER trigger_reject_banned_author BEFORE INSERT ON public.posts
    FOR EACH ROW EXECUTE FUNCTION public.reject_banned_author();

DROP TRIGGER IF EXISTS trigger_reject_banned_publish ON public.posts;
CREATE TRIGGER trigger_reject_banned_publish BEFORE UPDATE ON public.posts
    FOR EACH ROW
    WHEN (OLD.status = 'draft' AND NEW.status = 'published')
    EXECUTE FUNCTION public.reject_banned_author();

DROP TRIGGER IF EXISTS trigger_reject_banned_author ON public.comments;
CREATE TRIGGER trigger_reject_banned_author BEFORE INSERT ON public.comments
    FOR EACH ROW EXECUTE FUNCTION public.reject_banned_author();

DROP TRIGGER IF EXISTS trigger_reject_banned_author ON public.votes;
CREATE TRIGGER trigger_reject_banned_author BEFORE INSERT ON public.votes
    FOR EACH ROW EXECUTE FUNCTION public.reject_banned_author();

DROP TRIGGER IF EXISTS trigger_reject_banned_author ON public.comment_votes;
CREATE TRIGGER trigger_reject_banned_author BEFORE INSERT ON public.comment_votes
    FOR EACH ROW EXECUTE FUNCTION public.reject_banned_author();

-- =====================================================
-- 8. FUNCIONES DE ADMINISTRACIÓN
-- =====================================================
-- Se conserva admin_id en la firma para no romper a los clientes, pero se
-- ignora: quien decide es la sesión.

CREATE OR REPLACE FUNCTION public.require_site_admin()
RETURNS UUID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF NOT public.is_site_admin() THEN
        RAISE EXCEPTION 'Solo los administradores pueden realizar esta acción'
            USING ERRCODE = '42501';
    END IF;
    RETURN auth.uid();
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_group_request(request_id UUID, admin_id UUID)
RETURNS void AS $$
DECLARE
    v_admin UUID := public.require_site_admin();
    req_record RECORD;
    new_group_id UUID;
BEGIN
    SELECT * INTO req_record
    FROM public.group_creation_requests
    WHERE id = request_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Solicitud no encontrada';
    END IF;

    IF req_record.status <> 'pending' THEN
        RAISE EXCEPTION 'La solicitud ya ha sido procesada';
    END IF;

    INSERT INTO public.groups (name, slug, description, is_public, is_active, created_by, color, post_creation_type)
    VALUES (req_record.name, req_record.slug, req_record.description, req_record.is_public, true, req_record.requested_by, '#6366f1', 'anyone')
    RETURNING id INTO new_group_id;

    INSERT INTO public.group_members (group_id, user_id, role)
    VALUES (new_group_id, req_record.requested_by, 'admin');

    UPDATE public.group_creation_requests
    SET status = 'approved', reviewed_by = v_admin, reviewed_at = now()
    WHERE id = request_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.reject_group_request(request_id UUID, admin_id UUID, reason TEXT)
RETURNS void AS $$
DECLARE
    v_admin UUID := public.require_site_admin();
BEGIN
    UPDATE public.group_creation_requests
    SET status = 'rejected', reviewed_by = v_admin, reviewed_at = now(), rejection_reason = reason
    WHERE id = request_id AND status = 'pending';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.approve_moderation_request(
    request_id UUID,
    admin_id UUID,
    notes TEXT DEFAULT NULL
)
RETURNS void AS $$
DECLARE
    v_admin UUID := public.require_site_admin();
    req RECORD;
BEGIN
    SELECT * INTO req FROM public.moderation_requests WHERE id = request_id FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Petición no encontrada';
    END IF;

    IF req.status <> 'pending' THEN
        RAISE EXCEPTION 'La petición ya ha sido procesada';
    END IF;

    UPDATE public.posts
    SET is_deleted = true, deleted_at = now()
    WHERE id = req.post_id;

    UPDATE public.moderation_requests
    SET status = 'approved', reviewed_by = v_admin, reviewed_at = now(),
        admin_notes = notes, updated_at = now()
    WHERE id = request_id;

    INSERT INTO public.notifications (user_id, type, title, message, post_id, actor_id, actor_name, metadata)
    VALUES (
        req.requested_by,
        'moderation_approved',
        'Petición de moderación aprobada',
        'Tu petición para eliminar un post ha sido aprobada',
        req.post_id,
        v_admin,
        (SELECT COALESCE(name, username) FROM public.users WHERE id = v_admin),
        jsonb_build_object('reason', req.reason, 'admin_notes', notes)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.reject_moderation_request(
    request_id UUID,
    admin_id UUID,
    notes TEXT
)
RETURNS void AS $$
DECLARE
    v_admin UUID := public.require_site_admin();
    req RECORD;
BEGIN
    SELECT * INTO req FROM public.moderation_requests WHERE id = request_id FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Petición no encontrada';
    END IF;

    IF req.status <> 'pending' THEN
        RAISE EXCEPTION 'La petición ya ha sido procesada';
    END IF;

    UPDATE public.moderation_requests
    SET status = 'rejected', reviewed_by = v_admin, reviewed_at = now(),
        admin_notes = notes, updated_at = now()
    WHERE id = request_id;

    INSERT INTO public.notifications (user_id, type, title, message, actor_id, actor_name, metadata)
    VALUES (
        req.requested_by,
        'moderation_rejected',
        'Petición de moderación rechazada',
        'Tu petición para eliminar un post ha sido rechazada',
        v_admin,
        (SELECT COALESCE(name, username) FROM public.users WHERE id = v_admin),
        jsonb_build_object('reason', req.reason, 'admin_notes', notes)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.ban_user(
    target_user_id UUID,
    admin_id UUID,
    ban_reason TEXT,
    ban_type_val VARCHAR(20),
    expires_at_val TIMESTAMP WITH TIME ZONE DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
    v_admin UUID := public.require_site_admin();
    new_ban_id UUID;
BEGIN
    IF target_user_id = v_admin THEN
        RAISE EXCEPTION 'No puedes banearte a ti mismo';
    END IF;

    -- Sin fecha, un ban temporal no llegaría a aplicarse nunca.
    IF ban_type_val = 'temporary' AND (expires_at_val IS NULL OR expires_at_val <= now()) THEN
        RAISE EXCEPTION 'Un ban temporal necesita una fecha de expiración futura';
    END IF;

    UPDATE public.user_bans
    SET is_active = false, updated_at = now()
    WHERE user_id = target_user_id AND is_active = true;

    INSERT INTO public.user_bans (user_id, banned_by, reason, ban_type, expires_at, is_active)
    VALUES (target_user_id, v_admin, ban_reason, ban_type_val, expires_at_val, true)
    RETURNING id INTO new_ban_id;

    INSERT INTO public.notifications (user_id, type, title, message, actor_id, actor_name, metadata)
    VALUES (
        target_user_id,
        'ban',
        'Has sido suspendido',
        CASE
            WHEN ban_type_val = 'permanent' THEN 'Tu cuenta ha sido suspendida permanentemente'
            ELSE 'Tu cuenta ha sido suspendida temporalmente hasta ' || expires_at_val::TEXT
        END,
        v_admin,
        (SELECT COALESCE(name, username) FROM public.users WHERE id = v_admin),
        jsonb_build_object('reason', ban_reason, 'ban_type', ban_type_val, 'expires_at', expires_at_val)
    );

    RETURN new_ban_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.unban_user(
    target_user_id UUID,
    admin_id UUID,
    unban_reason_val TEXT DEFAULT 'Apelación aprobada'
)
RETURNS void AS $$
DECLARE
    v_admin UUID := public.require_site_admin();
BEGIN
    UPDATE public.user_bans
    SET is_active = false, unbanned_at = now(), unbanned_by = v_admin,
        unban_reason = unban_reason_val, updated_at = now()
    WHERE user_id = target_user_id AND is_active = true;

    INSERT INTO public.notifications (user_id, type, title, message, actor_id, actor_name, metadata)
    VALUES (
        target_user_id,
        'unban',
        'Suspensión removida',
        'Tu suspensión ha sido removida. Puedes volver a participar en la comunidad.',
        v_admin,
        (SELECT COALESCE(name, username) FROM public.users WHERE id = v_admin),
        jsonb_build_object('reason', unban_reason_val)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- Búsqueda de usuarios del panel de admin. Es la única vía de leer emails una
-- vez aplicada 20261226130000.
CREATE OR REPLACE FUNCTION public.admin_search_users(p_search TEXT)
RETURNS TABLE (
    id UUID,
    email TEXT,
    username TEXT,
    name TEXT,
    is_admin BOOLEAN,
    created_at TIMESTAMPTZ
) AS $$
DECLARE
    v_pattern TEXT;
BEGIN
    PERFORM public.require_site_admin();

    IF length(trim(COALESCE(p_search, ''))) = 0 THEN
        RETURN;
    END IF;

    -- % y _ del texto buscado son literales, no comodines.
    v_pattern := '%' || regexp_replace(trim(p_search), '([\\%_])', '\\\1', 'g') || '%';

    RETURN QUERY
    SELECT u.id, u.email, u.username, u.name, COALESCE(u.is_admin, false), u.created_at
    FROM public.users u
    WHERE u.email ILIKE v_pattern OR u.username ILIKE v_pattern OR u.name ILIKE v_pattern
    ORDER BY u.created_at DESC
    LIMIT 10;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '';

-- =====================================================
-- 9. CREACIÓN DIRECTA DE CANALES (sin aprobación)
-- =====================================================
CREATE OR REPLACE FUNCTION public.create_group(
    p_name TEXT,
    p_slug TEXT,
    p_description TEXT,
    p_is_public BOOLEAN DEFAULT true
)
RETURNS TEXT AS $$
DECLARE
    v_user UUID := auth.uid();
    v_name TEXT := trim(COALESCE(p_name, ''));
    v_slug TEXT := lower(trim(COALESCE(p_slug, '')));
    v_description TEXT := trim(COALESCE(p_description, ''));
    v_group_id UUID;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Debes iniciar sesión para crear un canal' USING ERRCODE = '42501';
    END IF;

    IF public.is_user_banned(v_user) THEN
        RAISE EXCEPTION 'Tu cuenta está suspendida' USING ERRCODE = '42501';
    END IF;

    IF length(v_name) NOT BETWEEN 3 AND 50 THEN
        RAISE EXCEPTION 'El nombre debe tener entre 3 y 50 caracteres' USING ERRCODE = '22023';
    END IF;

    IF length(v_slug) NOT BETWEEN 3 AND 50 OR v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' THEN
        RAISE EXCEPTION 'El slug debe tener entre 3 y 50 caracteres: minúsculas, números y guiones' USING ERRCODE = '22023';
    END IF;

    IF length(v_description) NOT BETWEEN 10 AND 500 THEN
        RAISE EXCEPTION 'La descripción debe tener entre 10 y 500 caracteres' USING ERRCODE = '22023';
    END IF;

    -- Sin revisión humana, este límite es lo que frena la creación masiva. El
    -- lock evita saltárselo con peticiones simultáneas.
    PERFORM pg_advisory_xact_lock(hashtextextended('create_group:' || v_user::text, 0));
    IF NOT public.is_site_admin() AND (
        SELECT count(*) FROM public.groups
        WHERE created_by = v_user AND created_at > now() - interval '24 hours'
    ) >= 5 THEN
        RAISE EXCEPTION 'Has alcanzado el límite de 5 canales por día' USING ERRCODE = '54000';
    END IF;

    INSERT INTO public.groups (name, slug, description, is_public, is_active, created_by, color, post_creation_type)
    VALUES (v_name, v_slug, v_description, COALESCE(p_is_public, true), true, v_user, '#6366f1', 'anyone')
    ON CONFLICT (slug) DO NOTHING
    RETURNING id INTO v_group_id;

    IF v_group_id IS NULL THEN
        RAISE EXCEPTION 'Ya existe un canal con ese slug' USING ERRCODE = '23505';
    END IF;

    INSERT INTO public.group_members (group_id, user_id, role)
    VALUES (v_group_id, v_user, 'admin');

    -- Si tenía una solicitud pendiente para este mismo canal, queda resuelta.
    UPDATE public.group_creation_requests
    SET status = 'approved', reviewed_at = now(), updated_at = now()
    WHERE requested_by = v_user AND slug = v_slug AND status = 'pending';

    RETURN v_slug;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- Invitar a alguien. Es la única forma de entrar en un canal privado.
CREATE OR REPLACE FUNCTION public.add_group_member(p_group_id UUID, p_username TEXT)
RETURNS void AS $$
DECLARE
    v_target UUID;
BEGIN
    IF NOT (
        public.is_site_admin()
        OR COALESCE(public.current_group_role(p_group_id) = 'admin', false)
    ) THEN
        RAISE EXCEPTION 'No tienes permisos para agregar miembros a este canal' USING ERRCODE = '42501';
    END IF;

    SELECT u.id INTO v_target
    FROM public.users u
    WHERE lower(u.username) = lower(ltrim(trim(p_username), '@'))
    -- Puede haber nombres que solo difieren en mayúsculas: gana el exacto.
    ORDER BY (u.username = ltrim(trim(p_username), '@')) DESC
    LIMIT 1;

    IF v_target IS NULL THEN
        RAISE EXCEPTION 'No existe ningún usuario con ese nombre' USING ERRCODE = 'P0002';
    END IF;

    INSERT INTO public.group_members (group_id, user_id, role)
    VALUES (p_group_id, v_target, 'member')
    ON CONFLICT (group_id, user_id) DO NOTHING;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- =====================================================
-- 10. PETICIONES DE MODERACIÓN, NOTIFICACIONES, PUSH
-- =====================================================
-- Un canal lo puede crear cualquiera, así que su admin solo puede pedir
-- moderación sobre posts de ese mismo canal.
DROP POLICY IF EXISTS "Moderators can create moderation requests" ON public.moderation_requests;
CREATE POLICY "Moderators can create moderation requests" ON public.moderation_requests
    FOR INSERT TO authenticated
    WITH CHECK (
        (SELECT auth.uid()) = requested_by
        AND status = 'pending'
        AND EXISTS (
            SELECT 1 FROM public.group_members gm
            WHERE gm.group_id = moderation_requests.group_id
              AND gm.user_id = (SELECT auth.uid())
              AND gm.role IN ('admin', 'moderator')
        )
        AND EXISTS (
            SELECT 1 FROM public.posts p
            WHERE p.id = moderation_requests.post_id
              AND p.group_id = moderation_requests.group_id
        )
    );

-- Las notificaciones las crean triggers SECURITY DEFINER y la service role;
-- ninguno necesita esta política, que permitía suplantarlas (y con ellas el
-- email que se envía por cada una).
DROP POLICY IF EXISTS "System can insert notifications" ON public.notifications;
REVOKE INSERT, UPDATE ON public.notifications FROM anon, authenticated;
GRANT UPDATE (is_read) ON public.notifications TO authenticated;

-- Faltaba: sin política de UPDATE no se podía reactivar ni desactivar el push.
DROP POLICY IF EXISTS "Users can update own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Users can update own push subscriptions" ON public.push_subscriptions
    FOR UPDATE TO authenticated
    USING ((SELECT auth.uid()) = user_id)
    WITH CHECK ((SELECT auth.uid()) = user_id);

-- =====================================================
-- 11. STORAGE: cada uno gestiona solo sus imágenes
-- =====================================================
DROP POLICY IF EXISTS "images_update_authenticated" ON storage.objects;
CREATE POLICY "images_update_authenticated" ON storage.objects
    FOR UPDATE TO authenticated
    USING (bucket_id = 'images' AND owner_id = (SELECT auth.uid())::text)
    WITH CHECK (bucket_id = 'images' AND owner_id = (SELECT auth.uid())::text);

DROP POLICY IF EXISTS "images_delete_authenticated" ON storage.objects;
CREATE POLICY "images_delete_authenticated" ON storage.objects
    FOR DELETE TO authenticated
    USING (bucket_id = 'images' AND owner_id = (SELECT auth.uid())::text);

-- =====================================================
-- 12. CONTADORES
-- =====================================================
-- Corrían con los permisos de quien se unía o publicaba, que no puede hacer
-- UPDATE sobre groups: RLS filtraba la fila y el contador no cambiaba.
ALTER FUNCTION public.update_group_member_count() SECURITY DEFINER SET search_path = public;
ALTER FUNCTION public.update_group_post_count() SECURITY DEFINER SET search_path = public;
ALTER FUNCTION public.update_group_event_count() SECURITY DEFINER SET search_path = public;

UPDATE public.groups g
SET member_count = (SELECT count(*) FROM public.group_members m WHERE m.group_id = g.id),
    event_count = (SELECT count(*) FROM public.events e WHERE e.group_id = g.id),
    post_count = (
        SELECT count(*) FROM public.posts p
        WHERE p.group_id = g.id AND p.status = 'published' AND p.is_deleted = false
    );

-- =====================================================
-- 13. search_path FIJO EN LAS DEMÁS SECURITY DEFINER
-- =====================================================
-- En bucle y por nombre porque no todas existen en todos los entornos: hay
-- bases que se aprovisionaron sin aplicar schema.sql completo.
DO $$
DECLARE
    fn regprocedure;
BEGIN
    FOR fn IN
        SELECT p.oid::regprocedure
        FROM pg_proc p
        WHERE p.pronamespace = 'public'::regnamespace
          AND p.proname IN (
              'handle_vote_notification', 'handle_comment_notification',
              'handle_reply_notification', 'handle_notification_email',
              'notify_admins_group_request', 'send_push_notification',
              'deactivate_push_subscription', 'can_edit_post',
              'soft_delete_post', 'soft_delete_comment'
          )
    LOOP
        EXECUTE format('ALTER FUNCTION %s SET search_path = public', fn);
    END LOOP;
END $$;

-- =====================================================
-- 14. QUIÉN PUEDE EJECUTAR QUÉ
-- =====================================================
-- Supabase concede EXECUTE a anon y authenticated por defecto, así que revocar
-- solo de PUBLIC no basta.

-- Internas: solo triggers y service role.
DO $$
DECLARE
    fn regprocedure;
BEGIN
    FOR fn IN
        SELECT p.oid::regprocedure
        FROM pg_proc p
        WHERE p.pronamespace = 'public'::regnamespace
          AND p.proname IN (
              'is_user_banned', 'send_push_notification',
              'deactivate_push_subscription', 'add_user_to_default_group'
          )
    LOOP
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn);
    END LOOP;
END $$;

-- Requieren sesión.
REVOKE EXECUTE ON FUNCTION public.require_site_admin() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.approve_group_request(UUID, UUID) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.reject_group_request(UUID, UUID, TEXT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.approve_moderation_request(UUID, UUID, TEXT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.reject_moderation_request(UUID, UUID, TEXT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.ban_user(UUID, UUID, TEXT, VARCHAR, TIMESTAMPTZ) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.unban_user(UUID, UUID, TEXT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_search_users(TEXT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.create_group(TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.add_group_member(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.require_site_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_group_request(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_group_request(UUID, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_moderation_request(UUID, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_moderation_request(UUID, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ban_user(UUID, UUID, TEXT, VARCHAR, TIMESTAMPTZ) TO authenticated;
GRANT EXECUTE ON FUNCTION public.unban_user(UUID, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_search_users(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_group(TEXT, TEXT, TEXT, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.add_group_member(UUID, TEXT) TO authenticated;

-- Usadas dentro de políticas: también las evalúan los anónimos.
GRANT EXECUTE ON FUNCTION public.is_site_admin() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_group_member(UUID) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_group_role(UUID) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_group_creator(UUID, UUID) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_create_post_in_group(UUID) TO anon, authenticated, service_role;

COMMIT;
