import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getBotApiKeyFromRequest, getValidBotApiKey, touchBotApiKeyUsage } from '@/lib/bot/auth'
import { getBotVisiblePostFilter } from '@/lib/bot/group-permissions'
import { parseBotPostFields, readBotBody, readBotUuid } from '@/lib/bot/validation'
import { logger } from '@/lib/security/logger'
import {
  buildPaginationMeta,
  checkBotReadRateLimit,
  fetchBotPage,
  limitBotRequests,
  parseBooleanQueryParam,
  parseBotPagination,
  parseUuidQueryParam,
} from '@/lib/bot/query'

export async function POST(request: Request) {
  try {
    const body = await readBotBody(request)
    const apiKey = getBotApiKeyFromRequest(request)

    if (!apiKey) {
      return NextResponse.json({ error: 'API key is required in headers' }, { status: 400 })
    }

    const parsed = parseBotPostFields(body)
    if (!parsed.fields) {
      return NextResponse.json({ error: parsed.error }, { status: 400 })
    }

    const { title, content, tags, imageUrl, status } = parsed.fields
    if (!title) {
      return NextResponse.json({ error: 'title debe tener entre 5 y 300 caracteres' }, { status: 400 })
    }

    const hasGroupId = body.groupId !== undefined && body.groupId !== null && body.groupId !== ''
    const groupId = readBotUuid(body.groupId)
    if (hasGroupId && !groupId) {
      return NextResponse.json({ error: 'groupId debe ser un UUID válido' }, { status: 400 })
    }

    const key = await getValidBotApiKey(apiKey)
    if (!key) {
      return NextResponse.json({ error: 'API key inválida' }, { status: 401 })
    }

    const limited = limitBotRequests(key.id, 'posts:write', 10)
    if (limited) return limited

    const supabase = createAdminClient()
    const { data, error } = await supabase.rpc('create_post_with_api_key', {
      p_api_key: apiKey,
      p_title: title,
      p_content: content ?? undefined,
      p_group_id: groupId ?? undefined,
      p_tags: tags ?? undefined,
      p_image_url: imageUrl ?? undefined,
      p_status: status ?? 'published',
    })

    if (error) {
      return NextResponse.json({ error: error.message || 'No se pudo crear el post' }, { status: error.code === '42501' ? 403 : 400 })
    }

    return NextResponse.json({ post: data }, { status: 201 })
  } catch (error) {
    logger.error('Error creating bot post', error)
    return NextResponse.json({ error: 'Error interno' }, { status: 500 })
  }
}

export async function GET(request: Request) {
  const apiKey = getBotApiKeyFromRequest(request)

  if (!apiKey) {
    return NextResponse.json({ error: 'API key is required in headers' }, { status: 400 })
  }

  let key
  try {
    key = await getValidBotApiKey(apiKey)
  } catch (error) {
    logger.error('Error validating bot api key', error)
    return NextResponse.json({ error: 'No se pudo validar la API key' }, { status: 500 })
  }

  if (!key) {
    return NextResponse.json({ error: 'API key inválida' }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)

  const parsedPagination = parseBotPagination(searchParams)
  if (!parsedPagination.pagination) {
    return NextResponse.json({ error: parsedPagination.error || 'Paginación inválida' }, { status: 400 })
  }

  const mineParsed = parseBooleanQueryParam(searchParams.get('mine'), false)
  if (mineParsed.error) {
    return NextResponse.json({ error: mineParsed.error }, { status: 400 })
  }

  const groupIdParsed = parseUuidQueryParam(searchParams.get('groupId'))
  if (groupIdParsed.error) {
    return NextResponse.json({ error: groupIdParsed.error }, { status: 400 })
  }

  const statusParam = (searchParams.get('status') || '').trim()
  if (statusParam && statusParam !== 'draft' && statusParam !== 'published') {
    return NextResponse.json({ error: 'status inválido. Usa draft o published' }, { status: 400 })
  }

  const readLimit = checkBotReadRateLimit(key.id, 'posts:get')
  if (!readLimit.allowed) {
    return NextResponse.json(
      { error: 'Demasiadas solicitudes de lectura para el bot' },
      {
        status: 429,
        headers: { 'Retry-After': String(readLimit.retryAfterSeconds || 60) },
      }
    )
  }

  const { page, perPage, from, to } = parsedPagination.pagination

  // El cliente admin salta RLS, así que replicamos aquí el predicado de
  // posts_select_policy: nada borrado, y solo lo propio o lo publicado en
  // canales que el dueño de la key puede ver.
  let visibleFilter: string
  try {
    visibleFilter = await getBotVisiblePostFilter(key.user_id)
  } catch (error) {
    logger.error('Error loading bot owner groups', error)
    return NextResponse.json({ error: 'No se pudieron cargar los posts' }, { status: 500 })
  }

  const supabase = createAdminClient()
  const buildQuery = () => {
    let query = supabase
      .from('posts')
      .select(
        'id, user_id, group_id, title, content, tags, image_url, status, vote_count, created_at, updated_at, edited_at, is_bot_post, bot_name, channel:group_id(id)',
        { count: 'exact' }
      )
      .eq('is_deleted', false)
      .eq('channel.is_public', true)
      .eq('channel.is_active', true)
      .or(visibleFilter)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })

    if (mineParsed.value) {
      query = query.eq('user_id', key.user_id)
    }

    if (groupIdParsed.value) {
      query = query.eq('group_id', groupIdParsed.value)
    }

    if (statusParam) {
      query = query.eq('status', statusParam)
    }

    return query
  }

  const { rows, total, failed } = await fetchBotPage((start, end) => buildQuery().range(start, end), from, to)

  if (failed) {
    return NextResponse.json({ error: 'No se pudieron cargar los posts' }, { status: 500 })
  }

  await touchBotApiKeyUsage(key.id)

  return NextResponse.json({
    // `channel` solo existe para filtrar; no forma parte de la respuesta.
    posts: rows.map((row) => ({ ...row, channel: undefined })),
    pagination: buildPaginationMeta(page, perPage, total),
  })
}
