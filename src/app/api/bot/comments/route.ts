import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getBotApiKeyFromRequest, getValidBotApiKey, touchBotApiKeyUsage } from '@/lib/bot/auth'
import { canBotInteractWithPost, getBotVisiblePostFilter } from '@/lib/bot/group-permissions'
import { BOT_COMMENT_MAX, parseBotComment, readBotBody, readBotUuid } from '@/lib/bot/validation'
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
  const body = await readBotBody(request)
  const apiKey = getBotApiKeyFromRequest(request)
  const postId = readBotUuid(body.postId)
  const content = parseBotComment(body.content)
  const hasParentId = body.parentId !== undefined && body.parentId !== null && body.parentId !== ''
  const parentId = readBotUuid(body.parentId)

  if (!apiKey) {
    return NextResponse.json({ error: 'API key is required in headers' }, { status: 400 })
  }

  if (!postId) {
    return NextResponse.json({ error: 'postId debe ser un UUID válido' }, { status: 400 })
  }

  if (!content) {
    return NextResponse.json({ error: `content debe tener entre 1 y ${BOT_COMMENT_MAX} caracteres` }, { status: 400 })
  }

  if (hasParentId && !parentId) {
    return NextResponse.json({ error: 'parentId debe ser un UUID válido' }, { status: 400 })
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

  const limited = limitBotRequests(key.id, 'comments:write', 20)
  if (limited) return limited

  const allowed = await canBotInteractWithPost(key.id, key.user_id, postId)
  if (!allowed) {
    return NextResponse.json({ error: 'Sin permisos para comentar en este post' }, { status: 403 })
  }

  const supabase = createAdminClient()

  if (parentId) {
    const { data: parent, error: parentError } = await supabase
      .from('comments')
      .select('id')
      .eq('id', parentId)
      .eq('post_id', postId)
      .eq('is_deleted', false)
      .maybeSingle()

    if (parentError) {
      return NextResponse.json({ error: 'No se pudo validar el comentario padre' }, { status: 500 })
    }

    if (!parent) {
      return NextResponse.json({ error: 'El comentario padre no existe en este post' }, { status: 400 })
    }
  }

  const { data, error } = await supabase
    .from('comments')
    .insert({
      post_id: postId,
      user_id: key.user_id,
      content,
      parent_id: parentId,
    })
    .select('*')
    .single()

  if (error) {
    if (error.code === '42501') {
      return NextResponse.json({ error: error.message }, { status: 403 })
    }
    return NextResponse.json({ error: 'No se pudo crear el comentario' }, { status: 500 })
  }

  await touchBotApiKeyUsage(key.id)
  return NextResponse.json({ comment: data }, { status: 201 })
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

  const postIdParsed = parseUuidQueryParam(searchParams.get('postId'))
  if (postIdParsed.error) {
    return NextResponse.json({ error: postIdParsed.error }, { status: 400 })
  }

  const parentIdParsed = parseUuidQueryParam(searchParams.get('parentId'))
  if (parentIdParsed.error) {
    return NextResponse.json({ error: parentIdParsed.error }, { status: 400 })
  }

  const readLimit = checkBotReadRateLimit(key.id, 'comments:get')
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

  // El cliente admin salta RLS, así que replicamos aquí el predicado de la
  // política de SELECT de comments: nada borrado, y solo los propios o los de
  // posts que el dueño de la key puede ver.
  let visibleFilter: string
  try {
    visibleFilter = await getBotVisiblePostFilter(key.user_id)
  } catch (error) {
    logger.error('Error loading bot owner groups', error)
    return NextResponse.json({ error: 'No se pudieron cargar los comentarios' }, { status: 500 })
  }

  const supabase = createAdminClient()
  const buildQuery = () => {
    let query = supabase
      .from('comments')
      .select(
        'id, post_id, user_id, parent_id, content, vote_count, created_at, updated_at, post:post_id(id, channel:group_id(id))',
        { count: 'exact' }
      )
      .eq('is_deleted', false)
      .eq('post.is_deleted', false)
      .eq('post.channel.is_public', true)
      .eq('post.channel.is_active', true)
      .or(visibleFilter, { referencedTable: 'post' })
      .or(`user_id.eq.${key.user_id},post.not.is.null`)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })

    if (mineParsed.value) {
      query = query.eq('user_id', key.user_id)
    }

    if (postIdParsed.value) {
      query = query.eq('post_id', postIdParsed.value)
    }

    if (parentIdParsed.value) {
      query = query.eq('parent_id', parentIdParsed.value)
    }

    return query
  }

  const { rows, total, failed } = await fetchBotPage((start, end) => buildQuery().range(start, end), from, to)

  if (failed) {
    return NextResponse.json({ error: 'No se pudieron cargar los comentarios' }, { status: 500 })
  }

  await touchBotApiKeyUsage(key.id)

  return NextResponse.json({
    // `post` solo existe para filtrar; no forma parte de la respuesta.
    comments: rows.map((row) => ({ ...row, post: undefined })),
    pagination: buildPaginationMeta(page, perPage, total),
  })
}
