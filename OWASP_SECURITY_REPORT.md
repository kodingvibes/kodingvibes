# Estado de seguridad de KodingVibes

**Última revisión:** 2026-12-26, a partir del código y las migraciones del repositorio.

Este documento describe lo que el código hace hoy, incluidos los huecos conocidos.
No es una certificación ni el resultado de un pentest, y sustituye a los informes
anteriores, que atribuían a la app protecciones que no tenía.

Todo lo que depende de la base de datos supone aplicadas las migraciones
`20261226120000`, `20261226121000` y `20261226130000`. Sin ellas siguen abiertos los
fallos graves que corrigen, entre ellos que un usuario pudiera hacerse admin.

## A01: control de acceso

Las reglas de acceso viven en Postgres (RLS, permisos por columna, triggers y
funciones `SECURITY DEFINER`), no en la interfaz.

- Cada usuario edita solo su perfil y no puede cambiar `is_admin`.
- Los posts y comentarios siguen la privacidad de su canal. A un canal privado se
  entra solo por invitación (`add_group_member()`).
- Las funciones de administración comprueban la sesión, no el `admin_id` recibido.
- Las suspensiones se aplican con triggers, también para la API de bots.
- La edición de posts publicados se limita a 15 minutos para quien no es admin.
- `users.email` no se puede leer con la anon key ni con una sesión de usuario. Los
  admins buscan por email con `admin_search_users()`.
- `src/app/api/bot/*` usa la service role y salta RLS: cada ruta replica a mano los
  filtros. Es el punto más delicado al añadir endpoints.

## A02: datos sensibles

- HTTPS con HSTS (`max-age=63072000; includeSubDomains; preload`).
- Las claves de API de bots se guardan como hash SHA-256.
- **Las cookies de sesión no son `httpOnly`.** El cliente de Supabase del navegador
  necesita leerlas, así que un XSS podría robar la sesión.
- El token de acceso al chat viaja en la URL de redirección a
  `late.kodingvibes.com`. Caduca a los 5 minutos, pero puede quedar en registros e
  historial.

## A03: inyección

- **XSS:** el contenido se guarda tal cual y se muestra con `react-markdown` sin HTML
  crudo, que escapa las etiquetas y descarta los enlaces `javascript:`.
- **SQL:** las consultas pasan por PostgREST y funciones con parámetros. No hay
  detección de patrones de SQL, ni hace falta.
- La CSP permite `'unsafe-inline'` en scripts, por lo que **no frena un script
  inyectado**. Ver `CSP_NONCE_IMPLEMENTATION.md`.

## A04: límites de uso

| Límite | Dónde | Alcance real |
|---|---|---|
| 300 peticiones por minuto e IP | `src/middleware.ts` | Páginas, no `/api`. En memoria de cada instancia: se reinicia en cada arranque en frío |
| 5 comentarios por minuto, 3 posts por hora | Navegador | Se evita recargando la página o llamando a la API. Es una ayuda, no una protección |
| Por clave de API de bots | `src/lib/bot/query.ts` | En memoria de cada instancia |
| 5 canales por usuario cada 24 horas | `create_group()` | Aplicado en la base de datos |

No hay un límite de posts, comentarios o votos aplicado en el servidor.

## A05: configuración

`next.config.mjs` envía CSP, HSTS, `X-Frame-Options: DENY`,
`X-Content-Type-Options`, `Referrer-Policy` y `Permissions-Policy`. La CSP admite
`'unsafe-eval'` solo en desarrollo.

## A06: dependencias

El CI ejecuta `npm audit` en cada cambio. Consulta el estado actual con
`npm audit --omit=dev` (lo que llega a producción) y `npm run security:check`
(todo el árbol). Aquí no se copia el resultado porque caduca en días.

## A07: autenticación

- Solo se entra con Google, a través de Supabase Auth. No hay contraseñas propias.
- `next` se valida en el callback: solo admite rutas internas.
- Al cerrar sesión se cancela la suscripción push del navegador y se pide al chat que
  borre su sesión con un iframe a `late.kodingvibes.com`. Que funcione depende de que
  ese servicio permita ser enmarcado por `www.kodingvibes.com`.

## A08: integridad

- El webhook del chat se verifica con HMAC-SHA256. Sin `CHAT_BRIDGE_WEBHOOK_SECRET`,
  acepta peticiones sin firma fuera de producción y las rechaza en producción. La
  firma no caduca, pero un mensaje repetido no genera avisos duplicados.
- `notify-email` exige un secreto compartido con la base de datos
  (`NOTIFY_WEBHOOK_SECRET`).
- Las GitHub Actions `checkout` y `setup-node` están fijadas por hash.

## A09: registro y monitoreo

`src/lib/security/logger.ts` oculta campos con nombres como `token` o `password`,
pero solo lo usan las rutas de bots y de claves de API. El resto usa `console.error`.
**No hay alertas ni monitoreo de eventos de seguridad.**

## A10: SSRF

`src/app/api/og/route.tsx` descarga desde el servidor la imagen del post, que eligen
usuarios y bots. Solo acepta HTTPS hacia el almacenamiento público de Supabase y los
hosts de miniaturas de YouTube, sin redirecciones, con límite de tamaño y de tiempo.

La edge function `push-notification` haría peticiones a la URL de cada suscripción,
que también elige el usuario. Solo acepta la service role key y nada la llama hoy.

## Pendiente

1. CSP con nonces, para quitar `'unsafe-inline'`.
2. Límites de publicación en el servidor.
3. Alertas sobre errores y accesos anómalos.
4. Sacar el token del chat de la URL, en coordinación con `late`.

Para informar de una vulnerabilidad, contacta en privado con el equipo de
desarrollo. No abras un issue público.
