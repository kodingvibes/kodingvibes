# Solicitudes de canal (flujo anterior)

Los canales ya no necesitan aprobación. Cualquier usuario con sesión los crea al
instante desde `/groups/create` con la función `create_group()`, y queda como
administrador del canal.

## Cómo se crean ahora

`create_group(p_name, p_slug, p_description, p_is_public)` valida los datos en la
base de datos:

- Nombre de 3 a 50 caracteres.
- Slug de 3 a 50 caracteres: minúsculas, números y guiones sueltos.
- Descripción de 10 a 500 caracteres.
- Máximo 5 canales por usuario cada 24 horas (los admins globales no tienen límite).
- Un usuario suspendido no puede crear canales.

Los administradores globales **no** reciben un aviso cuando se crea un canal.

## Qué queda del flujo de solicitudes

- `group_creation_requests` conserva las solicitudes anteriores. Las pendientes se
  revisan en `/admin/group-requests`, con `approve_group_request()` y
  `reject_group_request()`.
- Si alguien con una solicitud pendiente crea directamente un canal con el mismo
  slug, la solicitud queda marcada como aprobada.
- `20261226130000_restrict_user_emails.sql` elimina la política que permitía crear
  solicitudes nuevas desde la app.
- El trigger que avisaba a los admins (`notify_admins_group_request`, tipo de
  notificación `group_request`) sigue existiendo, pero sin solicitudes nuevas no se
  dispara. Las notificaciones antiguas siguen enlazando a `/admin/group-requests`.
