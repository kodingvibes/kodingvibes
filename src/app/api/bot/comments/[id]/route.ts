import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getBotApiKeyFromRequest, getValidBotApiKey, touchBotApiKeyUsage } from '@/lib/bot/auth'
import { canBotActOnComment } from '@/lib/bot/group-permissions'
import { limitBotRequests } from '@/lib/bot/query'
import { BOT_COMMENT_MAX, parseBotComment, readBotBody } from '@/lib/bot/validation'
import { logger } from '@/lib/security/logger'

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const body = await readBotBody(request)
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

  const limited = limitBotRequests(key.id, 'comments:write', 20)
  if (limited) return limited

  const allowed = await canBotActOnComment(key.id, key.user_id, id)
  if (!allowed) {
    return NextResponse.json({ error: 'Sin permisos para gestionar este comentario' }, { status: 403 })
  }

  if (body.isDeleted === false) {
    return NextResponse.json({ error: 'No se puede restaurar contenido eliminado' }, { status: 400 })
  }

  const content = parseBotComment(body.content)
  if (body.content !== undefined && !content) {
    return NextResponse.json({ error: `content debe tener entre 1 y ${BOT_COMMENT_MAX} caracteres` }, { status: 400 })
  }

  const updatePayload: {
    content?: string
    is_deleted?: boolean
    deleted_at?: string
    updated_at: string
  } = {
    updated_at: new Date().toISOString(),
  }

  if (content) updatePayload.content = content
  if (body.isDeleted === true) {
    updatePayload.is_deleted = true
    updatePayload.deleted_at = new Date().toISOString()
  }

  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('comments')
    .update(updatePayload)
    .eq('id', id)
    .eq('is_deleted', false)
    .select('*')
    .single()

  if (error) {
    return NextResponse.json({ error: 'No se pudo actualizar el comentario' }, { status: 500 })
  }

  await touchBotApiKeyUsage(key.id)
  return NextResponse.json({ comment: data })
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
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

  const limited = limitBotRequests(key.id, 'comments:write', 20)
  if (limited) return limited

  const allowed = await canBotActOnComment(key.id, key.user_id, id)
  if (!allowed) {
    return NextResponse.json({ error: 'Sin permisos para eliminar este comentario' }, { status: 403 })
  }

  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('comments')
    .update({
      is_deleted: true,
      deleted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('id')
    .single()

  if (error) {
    return NextResponse.json({ error: 'No se pudo eliminar el comentario' }, { status: 500 })
  }

  await touchBotApiKeyUsage(key.id)
  return NextResponse.json({ deleted: true, id: data.id })
}
