import { NextResponse } from 'next/server'

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const readRateLimitMap = new Map<string, { count: number; resetTime: number }>()
const RATE_LIMIT_MAX_ENTRIES = 5000
const BOT_MAX_PAGE = 10000

export const BOT_MAX_PER_PAGE = 10

export interface BotPaginationInput {
  page: number
  perPage: number
  from: number
  to: number
}

export interface BotPaginationMeta {
  page: number
  perPage: number
  total: number
  totalPages: number
  hasNext: boolean
}

export function parseBooleanQueryParam(
  value: string | null,
  defaultValue: boolean
): { value: boolean; error?: string } {
  if (value === null || value.trim() === '') return { value: defaultValue }

  const normalized = value.trim().toLowerCase()
  if (normalized === 'true' || normalized === '1') return { value: true }
  if (normalized === 'false' || normalized === '0') return { value: false }

  return { value: defaultValue, error: 'Parámetro booleano inválido. Usa true o false.' }
}

export function parseUuidQueryParam(value: string | null): { value: string | null; error?: string } {
  if (!value || !value.trim()) return { value: null }
  const trimmed = value.trim()

  if (!UUID_REGEX.test(trimmed)) {
    return { value: null, error: 'UUID inválido en query params' }
  }

  return { value: trimmed }
}

export function parseBotPagination(searchParams: URLSearchParams): {
  pagination?: BotPaginationInput
  error?: string
} {
  const pageRaw = searchParams.get('page')
  const perPageRaw = searchParams.get('perPage')

  let page = 1
  if (pageRaw && pageRaw.trim() !== '') {
    page = Number.parseInt(pageRaw, 10)
    if (!Number.isInteger(page) || page < 1) {
      return { error: 'page debe ser un entero mayor o igual a 1' }
    }
    if (page > BOT_MAX_PAGE) {
      return { error: `page no puede ser mayor que ${BOT_MAX_PAGE}` }
    }
  }

  let perPage = BOT_MAX_PER_PAGE
  if (perPageRaw && perPageRaw.trim() !== '') {
    perPage = Number.parseInt(perPageRaw, 10)
    if (!Number.isInteger(perPage) || perPage < 1) {
      return { error: 'perPage debe ser un entero mayor o igual a 1' }
    }
  }

  perPage = Math.min(perPage, BOT_MAX_PER_PAGE)

  const from = (page - 1) * perPage
  const to = from + perPage - 1

  return {
    pagination: {
      page,
      perPage,
      from,
      to,
    },
  }
}

export function buildPaginationMeta(page: number, perPage: number, total: number): BotPaginationMeta {
  const safeTotal = Number.isFinite(total) && total > 0 ? total : 0
  const totalPages = safeTotal === 0 ? 0 : Math.ceil(safeTotal / perPage)

  return {
    page,
    perPage,
    total: safeTotal,
    totalPages,
    hasNext: page * perPage < safeTotal,
  }
}

export function checkBotReadRateLimit(
  apiKeyId: string,
  action: string,
  maxRequests: number = 60,
  windowMs: number = 60000
): { allowed: boolean; retryAfterSeconds?: number } {
  const key = `${apiKeyId}:${action}`
  const now = Date.now()
  const record = readRateLimitMap.get(key)

  if (!record || now > record.resetTime) {
    // Se borra antes de insertar para que el orden del Map siga el de
    // expiración: así las entradas más antiguas quedan siempre al principio.
    readRateLimitMap.delete(key)
    for (const [oldKey, old] of readRateLimitMap) {
      if (now <= old.resetTime && readRateLimitMap.size < RATE_LIMIT_MAX_ENTRIES) break
      readRateLimitMap.delete(oldKey)
    }
    readRateLimitMap.set(key, { count: 1, resetTime: now + windowMs })
    return { allowed: true }
  }

  if (record.count >= maxRequests) {
    const retryAfterSeconds = Math.max(1, Math.ceil((record.resetTime - now) / 1000))
    return { allowed: false, retryAfterSeconds }
  }

  record.count += 1
  return { allowed: true }
}

/** Primer filtro en memoria (por instancia) para las escrituras. Devuelve la respuesta 429 o null. */
export function limitBotRequests(apiKeyId: string, action: string, maxRequests: number): NextResponse | null {
  const limit = checkBotReadRateLimit(apiKeyId, action, maxRequests)
  if (limit.allowed) return null

  return NextResponse.json(
    { error: 'Demasiadas solicitudes para el bot' },
    {
      status: 429,
      headers: { 'Retry-After': String(limit.retryAfterSeconds || 60) },
    }
  )
}

interface BotPageResult<T> {
  data: T[] | null
  error: { code?: string } | null
  count: number | null
}

/**
 * PostgREST responde PGRST103 (416), sin total, cuando la página pedida está
 * más allá del final. Eso es una página vacía, no un error: se repite la
 * consulta desde el principio solo para conocer el total.
 */
export async function fetchBotPage<T>(
  run: (from: number, to: number) => PromiseLike<BotPageResult<T>>,
  from: number,
  to: number
): Promise<{ rows: T[]; total: number; failed: boolean }> {
  const result = await run(from, to)

  if (result.error?.code === 'PGRST103') {
    const first = await run(0, 0)
    return { rows: [], total: first.count ?? 0, failed: Boolean(first.error) }
  }

  return { rows: result.data ?? [], total: result.count ?? 0, failed: Boolean(result.error) }
}
