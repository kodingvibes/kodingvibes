# Notificaciones push

## Estado: no funcionan

El envío de notificaciones push **no está implementado** y la app no ofrece
activarlas: `PushNotificationPrompt` existe pero no está montado en ninguna página.
No lo montes hasta completar lo que falta, porque pediría permiso para algo que no
llega nunca.

Lo que sí funciona hoy:

- **Dentro de la app**: la campana y `/notifications` reciben los avisos por
  Supabase Realtime. Con permiso del navegador, muestran también una notificación
  del sistema mientras la página está abierta.
- **Por email**: la función `notify-email` avisa de comentarios y respuestas.

## Qué hay hecho

| Pieza | Estado |
|---|---|
| `src/config/push-notifications.ts` | Clave pública VAPID |
| `src/lib/push-notifications.ts` | Suscribir, guardar, comprobar y cancelar. Exige sesión y cancela la suscripción del navegador si no se puede guardar |
| `src/components/PushNotificationPrompt.tsx` | Interfaz, sin montar |
| `public/sw.js` | Muestra los mensajes `push` y abre la URL al hacer clic |
| Tabla `push_subscriptions` | Una fila por usuario y suscripción. Cada usuario lee y modifica solo las suyas |
| Tabla `push_notification_queue` y `send_push_notification()` | Nada las llama y nada procesa la cola |
| `supabase/functions/push-notification` | Sin firma ni cifrado válidos: no puede entregar mensajes |

Al cerrar sesión, la app cancela la suscripción del navegador, para que otra cuenta
en el mismo equipo no la herede.

## Qué falta

1. **Firmar y cifrar en la edge function.** El JWT de VAPID necesita una firma ES256
   y el contenido el cifrado `aes128gcm` (RFC 8291). Lo más simple es usar una
   librería de Web Push compatible con Deno.
2. **Disparar el envío** al insertar en `notifications`. La función solo acepta la
   service role key en `Authorization`, para que nadie pueda enviar avisos a otros.
3. **Hacer coincidir los datos con `sw.js`**, que lee la URL de `data.url`.
4. **Montar `PushNotificationPrompt`** cuando lo anterior esté probado.

## Configuración cuando se implemente

Secretos de la edge function:

```
VAPID_PUBLIC_KEY=<la misma de src/config/push-notifications.ts>
VAPID_PRIVATE_KEY=<clave privada de la pareja>
VAPID_SUBJECT=mailto:<correo de contacto>
```

Genera la pareja de claves en tu máquina con `npx web-push generate-vapid-keys`, no
en una web de terceros. La clave privada nunca se guarda en el repositorio.

Requisitos del navegador: HTTPS (o localhost) y, en iOS, versión 16.4 o superior con
la app instalada en la pantalla de inicio.
