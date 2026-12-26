const UUID_FORMAT = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

export const BOT_TITLE_MIN = 5
export const BOT_TITLE_MAX = 300
export const BOT_POST_CONTENT_MAX = 10000
export const BOT_COMMENT_MAX = 5000
const BOT_MAX_TAGS = 5
const BOT_TAG_MAX = 50
const BOT_IMAGE_URL_MAX = 2048

/** Cuerpo JSON como objeto. Un JSON inválido, `null` o un array cuentan como cuerpo vacío. */
export async function readBotBody(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null)
  return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {}
}

export function readBotUuid(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return UUID_FORMAT.test(trimmed) ? trimmed : null
}

export interface BotPostFields {
  title?: string
  content?: string | null
  tags?: string[] | null
  imageUrl?: string | null
  status?: 'draft' | 'published'
}

function isHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value)
    return protocol === 'https:' || protocol === 'http:'
  } catch {
    return false
  }
}

/** Valida los campos presentes de un post. Los ausentes quedan en undefined. */
export function parseBotPostFields(
  body: Record<string, unknown>
): { fields: BotPostFields; error?: undefined } | { fields?: undefined; error: string } {
  const fields: BotPostFields = {}

  if (body.title !== undefined) {
    const title = typeof body.title === 'string' ? body.title.trim() : ''
    if (title.length < BOT_TITLE_MIN || title.length > BOT_TITLE_MAX) {
      return { error: `title debe tener entre ${BOT_TITLE_MIN} y ${BOT_TITLE_MAX} caracteres` }
    }
    fields.title = title
  }

  if (body.content === null) {
    fields.content = null
  } else if (body.content !== undefined) {
    if (typeof body.content !== 'string' || body.content.length > BOT_POST_CONTENT_MAX) {
      return { error: `content debe ser un texto de ${BOT_POST_CONTENT_MAX} caracteres como máximo` }
    }
    fields.content = body.content
  }

  if (body.tags === null) {
    fields.tags = null
  } else if (body.tags !== undefined) {
    if (
      !Array.isArray(body.tags) ||
      !body.tags.every((tag): tag is string => typeof tag === 'string' && tag.length <= BOT_TAG_MAX)
    ) {
      return { error: `tags debe ser una lista de textos de ${BOT_TAG_MAX} caracteres como máximo` }
    }
    fields.tags = body.tags.slice(0, BOT_MAX_TAGS)
  }

  if (body.imageUrl === null || body.imageUrl === '') {
    fields.imageUrl = null
  } else if (body.imageUrl !== undefined) {
    if (
      typeof body.imageUrl !== 'string' ||
      body.imageUrl.length > BOT_IMAGE_URL_MAX ||
      !isHttpUrl(body.imageUrl)
    ) {
      return { error: 'imageUrl debe ser una URL http(s) válida' }
    }
    fields.imageUrl = body.imageUrl
  }

  if (body.status !== undefined && body.status !== null) {
    if (body.status !== 'draft' && body.status !== 'published') {
      return { error: 'status inválido. Usa draft o published' }
    }
    fields.status = body.status
  }

  return { fields }
}

export function parseBotComment(value: unknown): string | null {
  const content = typeof value === 'string' ? value.trim() : ''
  return content.length >= 1 && content.length <= BOT_COMMENT_MAX ? content : null
}
