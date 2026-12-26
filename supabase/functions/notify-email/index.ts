// notify-email
//
// Webhook receiver triggered by Supabase Database Webhooks on
// INSERT into public.notifications. Sends a transactional email
// via Brevo (ex-Sendinblue) when the notification target user has
// email_notifications = true.
//
// The DB trigger identifies itself with the x-webhook-secret header. The value
// lives in Vault (notify_webhook_secret) and in this function's secrets
// (NOTIFY_WEBHOOK_SECRET). Deploy with verify_jwt = false (supabase/config.toml):
// the trigger has no JWT to send.
//
// Required secrets:
//   NOTIFY_WEBHOOK_SECRET
//   BREVO_API_KEY
//   BREVO_FROM_EMAIL   (e.g. "noreply@madtrackers.com")
//   BREVO_FROM_NAME    (default: "KodingVibes")
//   SUPABASE_URL       (auto)
//   SUPABASE_SERVICE_ROLE_KEY  (auto)
//
// Payload (Supabase webhook):
//   { type: "INSERT", table: "notifications", record: { ... }, ... }

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

// Compares digests so the time taken does not depend on the matching prefix.
async function secretMatches(received: string, expected: string): Promise<boolean> {
  const encoder = new TextEncoder()
  const [a, b] = await Promise.all(
    [received, expected].map((v) => crypto.subtle.digest('SHA-256', encoder.encode(v))),
  )
  const x = new Uint8Array(a)
  const y = new Uint8Array(b)
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i]
  return diff === 0
}

interface NotificationRecord {
  id: string
  user_id: string
  type: 'upvote' | 'comment' | 'reply'
  title: string
  message: string
  post_id: string | null
  comment_id: string | null
  actor_id: string | null
  actor_name: string | null
  metadata?: Record<string, unknown>
}

interface WebhookPayload {
  type: 'INSERT' | 'UPDATE' | 'DELETE'
  table: string
  record: NotificationRecord
}

interface Recipient {
  email: string
  email_notifications: boolean
}

const FROM_NAME = Deno.env.get('BREVO_FROM_NAME') || 'KodingVibes'
const FROM_EMAIL = Deno.env.get('BREVO_FROM_EMAIL') || ''

function buildEmailBody(n: NotificationRecord, postUrl: string): { subject: string; html: string; text: string } {
  const actor = n.actor_name || 'Alguien'
  const typeLabel = n.type === 'reply' ? 'respondió a tu comentario' : 'comentó en tu post'

  const subject = `${n.title} · KodingVibes`

  const text =
    `Hola!\n\n` +
    `${actor} ${typeLabel}:\n` +
    `"${n.message.replace(/^"|"$/g, '')}"\n\n` +
    `Ver: ${postUrl}\n\n` +
    `— Equipo KodingVibes`

  const html = `
    <div style="font-family: -apple-system, system-ui, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px;">
      <h2 style="margin: 0 0 16px; color: #1f2937; font-size: 20px;">${escapeHtml(n.title)}</h2>
      <p style="margin: 0 0 12px; color: #4b5563; font-size: 15px; line-height: 1.5;">
        <strong>${escapeHtml(actor)}</strong> ${typeLabel}:
      </p>
      <blockquote style="margin: 0 0 20px; padding: 12px 16px; background: #f3f4f6; border-left: 3px solid #6366f1; color: #1f2937; font-size: 14px; line-height: 1.5;">
        ${escapeHtml(n.message)}
      </blockquote>
      <a href="${escapeHtml(postUrl)}" style="display: inline-block; background: #6366f1; color: white; padding: 10px 20px; border-radius: 8px; text-decoration: none; font-weight: 500; font-size: 14px;">
        Ver conversación
      </a>
      <p style="margin: 24px 0 0; color: #9ca3af; font-size: 12px;">
        Recibís este email porque tenés notificaciones activadas. Podés desactivarlas en tu perfil.
      </p>
    </div>
  `.trim()

  return { subject, html, text }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

async function sendViaBrevo(apiKey: string, to: string, body: { subject: string; html: string; text: string }) {
  if (!FROM_EMAIL) throw new Error('Missing BREVO_FROM_EMAIL')

  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    body: JSON.stringify({
      sender: { name: FROM_NAME, email: FROM_EMAIL },
      to: [{ email: to }],
      subject: body.subject,
      htmlContent: body.html,
      textContent: body.text,
    }),
  })

  if (!res.ok) {
    const errText = await res.text()
    throw new Error(`Brevo ${res.status}: ${errText}`)
  }
}

serve(async (req) => {
  try {
    const webhookSecret = Deno.env.get('NOTIFY_WEBHOOK_SECRET')
    if (!webhookSecret) throw new Error('Missing NOTIFY_WEBHOOK_SECRET')

    if (!(await secretMatches(req.headers.get('x-webhook-secret') ?? '', webhookSecret))) {
      return json({ error: 'Unauthorized' }, 401)
    }

    const brevoApiKey = Deno.env.get('BREVO_API_KEY')
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

    if (!brevoApiKey) throw new Error('Missing BREVO_API_KEY')
    if (!supabaseUrl || !supabaseServiceKey) throw new Error('Missing Supabase env vars')

    const payload: WebhookPayload = await req.json()

    if (payload.type !== 'INSERT' || payload.table !== 'notifications') {
      return json({ skipped: true })
    }

    const n = payload.record
    if (n?.type !== 'comment' && n?.type !== 'reply') {
      return json({ skipped: true, reason: 'type not email-worthy' })
    }
    if (!UUID_REGEX.test(n.user_id) || (n.post_id && !UUID_REGEX.test(n.post_id))) {
      return json({ error: 'Invalid record' }, 400)
    }

    // Look up the recipient's email + opt-in flag
    const lookup = await fetch(
      `${supabaseUrl}/rest/v1/users?id=eq.${n.user_id}&select=email,email_notifications`,
      { headers: { 'Authorization': `Bearer ${supabaseServiceKey}`, 'apikey': supabaseServiceKey } },
    )
    if (!lookup.ok) throw new Error(`User lookup ${lookup.status}`)
    const rows: Recipient[] = await lookup.json()
    const recipient = rows[0]
    if (!recipient?.email) return json({ skipped: true, reason: 'no email' })
    if (!recipient.email_notifications) return json({ skipped: true, reason: 'opted out' })

    const siteUrl = Deno.env.get('SITE_URL') || 'https://www.kodingvibes.com'
    const postUrl = n.post_id ? `${siteUrl}/post/${n.post_id}` : siteUrl
    await sendViaBrevo(brevoApiKey, recipient.email, buildEmailBody(n, postUrl))

    return json({ success: true })
  } catch (error) {
    console.error('notify-email error:', error)
    return json({ error: 'Internal error' }, 500)
  }
})
