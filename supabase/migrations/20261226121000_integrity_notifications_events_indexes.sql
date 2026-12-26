-- =====================================================
-- INTEGRIDAD, NOTIFICACIONES, EVENTOS E ÍNDICES
-- =====================================================
-- Aplicar justo después de 20261226120000. También es compatible con la app
-- anterior.

BEGIN;

-- =====================================================
-- 1. EMAIL: la fuente de verdad es auth.users
-- =====================================================
-- Hasta ahora cada usuario podía cambiar users.email por el de otro (y recibir
-- sus avisos). Se reparan las filas alteradas y se sincronizan los cambios.
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT u.id, a.email
        FROM public.users u JOIN auth.users a ON a.id = u.id
        WHERE a.email IS NOT NULL AND u.email IS DISTINCT FROM a.email
    LOOP
        BEGIN
            UPDATE public.users SET email = r.email WHERE id = r.id;
        EXCEPTION WHEN unique_violation THEN
            RAISE WARNING 'No se pudo reparar el email del usuario %: está repetido', r.id;
        END;
    END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.sync_user_email()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE public.users SET email = NEW.email, updated_at = now() WHERE id = NEW.id;
    RETURN NEW;
EXCEPTION WHEN unique_violation THEN
    -- No debe impedir que el usuario cambie su email de acceso.
    RAISE WARNING 'No se pudo sincronizar el email del usuario %', NEW.id;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS on_auth_user_email_changed ON auth.users;
CREATE TRIGGER on_auth_user_email_changed
    AFTER UPDATE OF email ON auth.users
    FOR EACH ROW
    WHEN (NEW.email IS NOT NULL AND OLD.email IS DISTINCT FROM NEW.email)
    EXECUTE FUNCTION public.sync_user_email();

-- =====================================================
-- 2. COMENTARIOS
-- =====================================================
-- Con un trigger y no con un CHECK: un CHECK se evalúa en cualquier UPDATE, y
-- votar o eliminar un comentario antiguo más largo fallaría.
CREATE OR REPLACE FUNCTION public.check_comment_length()
RETURNS TRIGGER AS $$
BEGIN
    IF length(NEW.content) > 10000 THEN
        RAISE EXCEPTION 'El comentario supera los 10000 caracteres' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

DROP TRIGGER IF EXISTS trigger_check_comment_length ON public.comments;
CREATE TRIGGER trigger_check_comment_length
    BEFORE INSERT OR UPDATE OF content ON public.comments
    FOR EACH ROW EXECUTE FUNCTION public.check_comment_length();

CREATE OR REPLACE FUNCTION public.check_comment_parent()
RETURNS TRIGGER AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.comments
        WHERE id = NEW.parent_id AND post_id = NEW.post_id
    ) THEN
        RAISE EXCEPTION 'El comentario al que respondes no pertenece a este post'
            USING ERRCODE = '23503';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS trigger_check_comment_parent ON public.comments;
CREATE TRIGGER trigger_check_comment_parent
    BEFORE INSERT ON public.comments
    FOR EACH ROW
    WHEN (NEW.parent_id IS NOT NULL)
    EXECUTE FUNCTION public.check_comment_parent();

-- =====================================================
-- 3. NOTIFICACIONES
-- =====================================================
-- Nunca se usa el email como nombre visible, porque llegaba a otros usuarios.
-- El literal final es necesario: con NULL el mensaje entero sería NULL y la
-- restricción NOT NULL bloquearía el comentario o el voto.
CREATE OR REPLACE FUNCTION public.display_name(p_user_id UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT COALESCE(
        (SELECT COALESCE(NULLIF(trim(name), ''), username)
         FROM public.users WHERE id = p_user_id),
        'Alguien'
    );
$$;

CREATE OR REPLACE FUNCTION public.handle_vote_notification()
RETURNS TRIGGER AS $$
DECLARE
    v_post RECORD;
    v_name TEXT;
BEGIN
    SELECT user_id, title, vote_count INTO v_post
    FROM public.posts WHERE id = NEW.post_id;

    IF v_post.user_id = NEW.user_id OR v_post.vote_count <= 0 OR v_post.vote_count % 5 <> 0 THEN
        RETURN NEW;
    END IF;

    -- Quitar y volver a poner el voto no debe repetir el aviso.
    IF EXISTS (
        SELECT 1 FROM public.notifications
        WHERE post_id = NEW.post_id AND type = 'upvote'
          AND metadata->>'vote_count' = v_post.vote_count::text
    ) THEN
        RETURN NEW;
    END IF;

    v_name := public.display_name(NEW.user_id);

    INSERT INTO public.notifications (user_id, type, title, message, post_id, actor_id, actor_name, metadata)
    VALUES (
        v_post.user_id, 'upvote', '¡Nuevos upvotes!',
        v_name || ' y otros han upvoteado tu post',
        NEW.post_id, NEW.user_id, v_name,
        jsonb_build_object('vote_count', v_post.vote_count, 'post_title', v_post.title)
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- Los triggers se ejecutan por orden alfabético: el nombre anterior corría
-- antes que vote_count_trigger y leía el conteo sin el voto nuevo.
DROP TRIGGER IF EXISTS trigger_vote_notification ON public.votes;
DROP TRIGGER IF EXISTS zz_vote_notification ON public.votes;
CREATE TRIGGER zz_vote_notification
    AFTER INSERT ON public.votes
    FOR EACH ROW
    WHEN (NEW.value > 0)
    EXECUTE FUNCTION public.handle_vote_notification();

CREATE OR REPLACE FUNCTION public.handle_comment_notification()
RETURNS TRIGGER AS $$
DECLARE
    v_post RECORD;
    v_name TEXT;
BEGIN
    SELECT user_id, title INTO v_post FROM public.posts WHERE id = NEW.post_id;

    IF v_post.user_id = NEW.user_id THEN
        RETURN NEW;
    END IF;

    v_name := public.display_name(NEW.user_id);

    INSERT INTO public.notifications (user_id, type, title, message, post_id, comment_id, actor_id, actor_name, metadata)
    VALUES (
        v_post.user_id, 'comment', 'Nuevo comentario',
        v_name || ' comentó en tu post "' || left(v_post.title, 30)
            || CASE WHEN length(v_post.title) > 30 THEN '...' ELSE '' END || '"',
        NEW.post_id, NEW.id, NEW.user_id, v_name,
        jsonb_build_object('post_title', v_post.title)
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.handle_reply_notification()
RETURNS TRIGGER AS $$
DECLARE
    v_parent RECORD;
    v_name TEXT;
BEGIN
    SELECT c.user_id, p.title INTO v_parent
    FROM public.comments c JOIN public.posts p ON p.id = c.post_id
    WHERE c.id = NEW.parent_id;

    IF v_parent.user_id = NEW.user_id THEN
        RETURN NEW;
    END IF;

    v_name := public.display_name(NEW.user_id);

    INSERT INTO public.notifications (user_id, type, title, message, post_id, comment_id, actor_id, actor_name, metadata)
    VALUES (
        v_parent.user_id, 'reply', 'Nueva respuesta',
        v_name || ' respondió a tu comentario en "' || left(v_parent.title, 30)
            || CASE WHEN length(v_parent.title) > 30 THEN '...' ELSE '' END || '"',
        NEW.post_id, NEW.id, NEW.user_id, v_name,
        jsonb_build_object('post_title', v_parent.title)
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.notify_admins_group_request()
RETURNS TRIGGER AS $$
DECLARE
    v_name TEXT := public.display_name(NEW.requested_by);
BEGIN
    INSERT INTO public.notifications (user_id, type, title, message, actor_id, actor_name, metadata)
    SELECT u.id, 'group_request', 'Nueva solicitud de canal',
           v_name || ' ha solicitado crear el canal "' || NEW.name || '"',
           NEW.requested_by, v_name,
           jsonb_build_object(
               'request_id', NEW.id, 'channel_name', NEW.name, 'channel_slug', NEW.slug,
               'description', NEW.description, 'is_public', NEW.is_public
           )
    FROM public.users u
    WHERE u.is_admin = true AND u.id <> NEW.requested_by;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- Emails ya guardados como nombre en notificaciones antiguas.
UPDATE public.notifications
SET message = replace(message, actor_name, 'Alguien'), actor_name = 'Alguien'
WHERE actor_name ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$';

-- El aviso por email identifica al llamante con un secreto compartido que se
-- guarda en Vault (notify_webhook_secret) y en la edge function
-- (NOTIFY_WEBHOOK_SECRET). Sin el secreto en Vault se envía sin cabecera. Un
-- fallo aquí nunca debe abortar el comentario que originó la notificación.
CREATE OR REPLACE FUNCTION public.handle_notification_email()
RETURNS TRIGGER AS $$
DECLARE
    v_base_url TEXT := COALESCE(
        NULLIF(current_setting('app.settings.supabase_url', true), ''),
        'https://dwxuzltrgjgwpcxkviuy.supabase.co'
    );
    v_secret TEXT;
BEGIN
    BEGIN
        EXECUTE 'SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = $1 LIMIT 1'
        INTO v_secret USING 'notify_webhook_secret';
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'notify-email: no se pudo leer el secreto: %', SQLERRM;
    END;

    PERFORM net.http_post(
        url := v_base_url || '/functions/v1/notify-email',
        headers := jsonb_strip_nulls(jsonb_build_object(
            'Content-Type', 'application/json',
            'x-webhook-secret', v_secret
        )),
        body := jsonb_build_object('type', TG_OP, 'table', TG_TABLE_NAME, 'record', to_jsonb(NEW))
    );
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'notify-email: no se pudo encolar el aviso: %', SQLERRM;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS trg_notify_email_on_notification ON public.notifications;
CREATE TRIGGER trg_notify_email_on_notification
    AFTER INSERT ON public.notifications
    FOR EACH ROW
    WHEN (NEW.type IN ('comment', 'reply'))
    EXECUTE FUNCTION public.handle_notification_email();

-- La campana escucha los INSERT por Realtime; cada uno recibe solo los suyos
-- porque Realtime respeta la política de SELECT.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime' AND NOT puballtables)
       AND NOT EXISTS (
           SELECT 1 FROM pg_publication_tables
           WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications'
       ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
    END IF;
END $$;

-- =====================================================
-- 4. EVENTOS
-- =====================================================
-- "Público" significa visible para no miembros, y solo en canales públicos.
DROP POLICY IF EXISTS "Events are viewable by group members or if public" ON public.events;
CREATE POLICY "Events are viewable by group members or if public" ON public.events
    FOR SELECT
    USING (
        (is_public = true AND EXISTS (
            SELECT 1 FROM public.groups g
            WHERE g.id = events.group_id AND g.is_public = true AND g.is_active = true
        ))
        OR public.is_group_member(group_id)
        OR created_by = (SELECT auth.uid())
        OR (SELECT public.is_site_admin())
    );

DROP POLICY IF EXISTS "Group members can create events" ON public.events;
CREATE POLICY "Group members can create events" ON public.events
    FOR INSERT TO authenticated
    WITH CHECK (
        created_by = (SELECT auth.uid())
        AND public.is_group_member(group_id)
    );

REVOKE UPDATE ON public.events FROM anon, authenticated;
GRANT UPDATE (title, description, event_type, start_date, end_date, location,
              meeting_link, max_attendees, is_public, status, updated_at)
    ON public.events TO authenticated;

-- El EXISTS sobre events hereda su política de SELECT.
DROP POLICY IF EXISTS "Event attendees are viewable by event viewers" ON public.event_attendees;
CREATE POLICY "Event attendees are viewable by event viewers" ON public.event_attendees
    FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.events e WHERE e.id = event_attendees.event_id));

DROP POLICY IF EXISTS "Users can register themselves for events" ON public.event_attendees;
CREATE POLICY "Users can register themselves for events" ON public.event_attendees
    FOR INSERT TO authenticated
    WITH CHECK (
        user_id = (SELECT auth.uid())
        AND EXISTS (SELECT 1 FROM public.events e WHERE e.id = event_attendees.event_id)
    );

REVOKE UPDATE ON public.event_attendees FROM anon, authenticated;
GRANT UPDATE (status) ON public.event_attendees TO authenticated;

CREATE OR REPLACE FUNCTION public.reject_banned_event_creator()
RETURNS TRIGGER AS $$
BEGIN
    IF public.is_user_banned(NEW.created_by) THEN
        RAISE EXCEPTION 'Tu cuenta está suspendida' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS trigger_reject_banned_author ON public.events;
CREATE TRIGGER trigger_reject_banned_author BEFORE INSERT ON public.events
    FOR EACH ROW EXECUTE FUNCTION public.reject_banned_event_creator();

-- =====================================================
-- 5. BOTS: rol de moderador solo en canales propios
-- =====================================================
DROP POLICY IF EXISTS "Users can manage own bot group roles" ON public.user_api_key_group_roles;
CREATE POLICY "Users can manage own bot group roles" ON public.user_api_key_group_roles
    FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.user_api_keys k
            WHERE k.id = user_api_key_group_roles.api_key_id AND k.user_id = (SELECT auth.uid())
        )
    )
    WITH CHECK (
        assigned_by = (SELECT auth.uid())
        AND public.is_group_creator(group_id, (SELECT auth.uid()))
        AND EXISTS (
            SELECT 1 FROM public.user_api_keys k
            WHERE k.id = user_api_key_group_roles.api_key_id AND k.user_id = (SELECT auth.uid())
        )
    );

-- La app llama a esta función con la service role tras validar los datos y
-- aplicar los límites por key. Abierta a anon, permitía saltarse ambos.
DO $$
DECLARE
    f REGPROCEDURE;
BEGIN
    FOR f IN
        SELECT p.oid::regprocedure FROM pg_proc p
        WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'create_post_with_api_key'
    LOOP
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
    END LOOP;
END $$;

-- =====================================================
-- 6. BORRADO DE CANALES Y ADMINS
-- =====================================================
-- Suma al contador de un canal, salvo que el canal (o su creador) se esté
-- borrando: el trigger de más abajo oculta posts durante ese borrado, y tocar
-- la fila del canal en ese momento aborta el DELETE.
CREATE OR REPLACE FUNCTION public.bump_group_counter(p_group_id UUID, p_counter TEXT, p_delta INTEGER)
RETURNS void AS $$
BEGIN
    IF p_group_id::text = current_setting('app.deleting_group', true) THEN
        RETURN;
    END IF;

    UPDATE public.groups g
    SET member_count = GREATEST(COALESCE(g.member_count, 0) + CASE WHEN p_counter = 'member' THEN p_delta ELSE 0 END, 0),
        post_count = GREATEST(COALESCE(g.post_count, 0) + CASE WHEN p_counter = 'post' THEN p_delta ELSE 0 END, 0),
        event_count = GREATEST(COALESCE(g.event_count, 0) + CASE WHEN p_counter = 'event' THEN p_delta ELSE 0 END, 0)
    WHERE g.id = p_group_id
      AND EXISTS (SELECT 1 FROM public.users u WHERE u.id = g.created_by);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

REVOKE EXECUTE ON FUNCTION public.bump_group_counter(UUID, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.update_group_member_count()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM public.bump_group_counter(NEW.group_id, 'member', 1);
    ELSE
        PERFORM public.bump_group_counter(OLD.group_id, 'member', -1);
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.update_group_event_count()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM public.bump_group_counter(NEW.group_id, 'event', 1);
    ELSE
        PERFORM public.bump_group_counter(OLD.group_id, 'event', -1);
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- Solo cuentan los posts publicados y no eliminados.
CREATE OR REPLACE FUNCTION public.update_group_post_count()
RETURNS TRIGGER AS $$
DECLARE
    v_old UUID;
    v_new UUID;
BEGIN
    IF TG_OP <> 'INSERT' AND OLD.status = 'published' AND NOT OLD.is_deleted THEN
        v_old := OLD.group_id;
    END IF;
    IF TG_OP <> 'DELETE' AND NEW.status = 'published' AND NOT NEW.is_deleted THEN
        v_new := NEW.group_id;
    END IF;

    IF v_old IS DISTINCT FROM v_new THEN
        PERFORM public.bump_group_counter(v_old, 'post', -1);
        PERFORM public.bump_group_counter(v_new, 'post', 1);
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- posts.group_id es ON DELETE SET NULL: al borrarse un canal privado (también
-- en cascada, al borrar a su creador) sus posts pasaban a ser públicos.
CREATE OR REPLACE FUNCTION public.hide_private_group_posts()
RETURNS TRIGGER AS $$
BEGIN
    PERFORM set_config('app.deleting_group', OLD.id::text, true);
    UPDATE public.posts
    -- group_id a NULL aquí mismo: si otro trigger de la cascada vuelve a tocar
    -- el post, su clave foránea apuntaría a un canal que ya no existe.
    SET is_deleted = true, deleted_at = COALESCE(deleted_at, now()), group_id = NULL
    WHERE group_id = OLD.id;
    PERFORM set_config('app.deleting_group', '', true);
    RETURN OLD;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS trigger_hide_private_group_posts ON public.groups;
CREATE TRIGGER trigger_hide_private_group_posts
    BEFORE DELETE ON public.groups
    FOR EACH ROW
    WHEN (OLD.is_public IS NOT TRUE)
    EXECUTE FUNCTION public.hide_private_group_posts();

-- Era NOT NULL con ON DELETE SET NULL: impedía borrar a un admin que hubiera
-- suspendido a alguien.
ALTER TABLE public.user_bans ALTER COLUMN banned_by DROP NOT NULL;

-- =====================================================
-- 7. ÍNDICES PARA LAS CONSULTAS REALES
-- =====================================================
CREATE INDEX IF NOT EXISTS idx_posts_feed_recent ON public.posts (created_at DESC)
    WHERE is_deleted = false AND status = 'published';
CREATE INDEX IF NOT EXISTS idx_posts_feed_votes ON public.posts (vote_count DESC, created_at DESC)
    WHERE is_deleted = false AND status = 'published';
CREATE INDEX IF NOT EXISTS idx_posts_group_recent ON public.posts (group_id, created_at DESC)
    WHERE is_deleted = false AND status = 'published';
CREATE INDEX IF NOT EXISTS idx_posts_api_key_id ON public.posts (api_key_id) WHERE api_key_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_comments_post_created ON public.comments (post_id, created_at);
CREATE INDEX IF NOT EXISTS idx_comments_user_recent ON public.comments (user_id, created_at DESC)
    WHERE is_deleted = false;
CREATE INDEX IF NOT EXISTS idx_notifications_user_recent ON public.notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_post_id ON public.notifications (post_id);
CREATE INDEX IF NOT EXISTS idx_notifications_comment_id ON public.notifications (comment_id);

COMMIT;
