import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getBotApiKeyFromRequest, getValidBotApiKey, touchBotApiKeyUsage } from '@/lib/bot/auth'
import { buildPaginationMeta, fetchBotPage, limitBotRequests, parseBotPagination } from '@/lib/bot/query'
import { readBotBody, readBotUuid } from '@/lib/bot/validation'
import { logger } from '@/lib/security/logger'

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

  const limited = limitBotRequests(key.id, 'group-roles:get', 60)
  if (limited) return limited

  const { page, perPage, from, to } = parsedPagination.pagination

  const supabase = createAdminClient()
  const { rows, total, failed } = await fetchBotPage(
    (start, end) =>
      supabase
        .from('user_api_key_group_roles')
        .select('id, group_id, role, created_at, updated_at', { count: 'exact' })
        .eq('api_key_id', key.id)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(start, end),
    from,
    to
  )

  if (failed) {
    return NextResponse.json({ error: 'No se pudieron cargar los roles del bot' }, { status: 500 })
  }

  await touchBotApiKeyUsage(key.id)
  return NextResponse.json({
    roles: rows,
    pagination: buildPaginationMeta(page, perPage, total),
  })
}

export async function POST(request: Request) {
  const body = await readBotBody(request)
  const apiKey = getBotApiKeyFromRequest(request)
  const groupId = readBotUuid(body.groupId)
  const role = body.role === 'moderator' ? 'moderator' : 'member'

  if (!apiKey || !groupId) {
    return NextResponse.json({ error: 'API key in headers and groupId (UUID) are required' }, { status: 400 })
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

  const limited = limitBotRequests(key.id, 'group-roles:write', 10)
  if (limited) return limited

  const supabase = createAdminClient()

  const { data: group, error: groupError } = await supabase
    .from('groups')
    .select('id, created_by, is_active')
    .eq('id', groupId)
    .single()

  if (groupError || !group || !group.is_active) {
    return NextResponse.json({ error: 'Grupo inválido' }, { status: 404 })
  }

  if (group.created_by !== key.user_id) {
    return NextResponse.json(
      { error: 'Solo el dueño del grupo puede asignar rol al bot' },
      { status: 403 }
    )
  }

  const { data, error } = await supabase
    .from('user_api_key_group_roles')
    .upsert(
      {
        api_key_id: key.id,
        group_id: groupId,
        role,
        assigned_by: key.user_id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'api_key_id,group_id' }
    )
    .select('id, group_id, role, created_at, updated_at')
    .single()

  if (error) {
    return NextResponse.json({ error: 'No se pudo asignar el rol del bot' }, { status: 500 })
  }

  await touchBotApiKeyUsage(key.id)
  return NextResponse.json({ role: data })
}
