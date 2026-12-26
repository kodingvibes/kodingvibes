import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getBotApiKeyFromRequest, getValidBotApiKey, touchBotApiKeyUsage } from '@/lib/bot/auth'
import { canBotActOnPost, canBotModerateGroup } from '@/lib/bot/group-permissions'
import { limitBotRequests } from '@/lib/bot/query'
import { parseBotPostFields, readBotBody } from '@/lib/bot/validation'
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

  if (body.isDeleted === false) {
    return NextResponse.json({ error: 'No se puede restaurar contenido eliminado' }, { status: 400 })
  }

  const parsed = parseBotPostFields(body)
  if (!parsed.fields) {
    return NextResponse.json({ error: parsed.error }, { status: 400 })
  }
  const fields = parsed.fields

  const limited = limitBotRequests(key.id, 'posts:write', 10)
  if (limited) return limited

  const supabase = createAdminClient()
  const { data: currentPost, error: currentPostError } = await supabase
    .from('posts')
    .select('id, user_id, group_id, status, is_deleted')
    .eq('id', id)
    .single()

  if (currentPostError || !currentPost || currentPost.is_deleted) {
    return NextResponse.json({ error: 'Post no encontrado' }, { status: 404 })
  }

  const canManageCurrent = await canBotActOnPost(key.id, key.user_id, id)
  if (!canManageCurrent) {
    return NextResponse.json({ error: 'Sin permisos para gestionar este post' }, { status: 403 })
  }

  // Republicar reinicia la fecha del post: serviría para subirlo en el feed.
  if (currentPost.status === 'published' && fields.status === 'draft') {
    return NextResponse.json({ error: 'Un post publicado no puede volver a ser borrador' }, { status: 400 })
  }

  if (fields.status === 'published' && currentPost.group_id) {
    const canModerate = await canBotModerateGroup(key.id, key.user_id, currentPost.group_id)
    const isOwnerPost = currentPost.user_id === key.user_id
    if (!isOwnerPost && !canModerate) {
      return NextResponse.json(
        { error: 'Solo el bot moderador del grupo puede publicar posts de terceros' },
        { status: 403 }
      )
    }
  }

  const updatePayload: {
    title?: string
    content?: string | null
    tags?: string[] | null
    image_url?: string | null
    status?: 'draft' | 'published'
    is_deleted?: boolean
    deleted_at?: string
    edited_at?: string
    updated_at: string
  } = {
    updated_at: new Date().toISOString(),
    edited_at: new Date().toISOString(),
  }

  if (fields.title !== undefined) updatePayload.title = fields.title
  if (fields.content !== undefined) updatePayload.content = fields.content
  if (fields.tags !== undefined) updatePayload.tags = fields.tags
  if (fields.imageUrl !== undefined) updatePayload.image_url = fields.imageUrl
  if (fields.status !== undefined) updatePayload.status = fields.status
  if (body.isDeleted === true) {
    updatePayload.is_deleted = true
    updatePayload.deleted_at = new Date().toISOString()
  }

  const { data, error } = await supabase
    .from('posts')
    .update(updatePayload)
    .eq('id', id)
    .eq('is_deleted', false)
    .select('*')
    .single()

  if (error) {
    return NextResponse.json({ error: 'No se pudo actualizar el post' }, { status: 500 })
  }

  await touchBotApiKeyUsage(key.id)
  return NextResponse.json({ post: data })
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

  const limited = limitBotRequests(key.id, 'posts:write', 10)
  if (limited) return limited

  const allowed = await canBotActOnPost(key.id, key.user_id, id)
  if (!allowed) {
    return NextResponse.json({ error: 'Sin permisos para eliminar este post' }, { status: 403 })
  }

  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('posts')
    .update({
      is_deleted: true,
      deleted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('id')
    .single()

  if (error) {
    return NextResponse.json({ error: 'No se pudo eliminar el post' }, { status: 500 })
  }

  await touchBotApiKeyUsage(key.id)
  return NextResponse.json({ deleted: true, id: data.id })
}
