import { createAdminClient } from '@/lib/supabase/admin'

export async function canBotModerateGroup(apiKeyId: string, ownerUserId: string, groupId: string): Promise<boolean> {
  const supabase = createAdminClient()

  const { data: group, error: groupError } = await supabase
    .from('groups')
    .select('created_by, is_active')
    .eq('id', groupId)
    .single()

  if (groupError || !group || !group.is_active) return false
  if (group.created_by !== ownerUserId) return false

  const { data: botRole, error: roleError } = await supabase
    .from('user_api_key_group_roles')
    .select('role')
    .eq('api_key_id', apiKeyId)
    .eq('group_id', groupId)
    .maybeSingle()

  if (roleError) return false
  return botRole?.role === 'moderator'
}

export async function canBotActOnPost(apiKeyId: string, ownerUserId: string, postId: string): Promise<boolean> {
  const supabase = createAdminClient()
  const { data: post, error } = await supabase
    .from('posts')
    .select('group_id, user_id, is_deleted')
    .eq('id', postId)
    .single()

  if (error || !post || post.is_deleted) return false

  if (post.user_id === ownerUserId) return true
  if (!post.group_id) return false

  return canBotModerateGroup(apiKeyId, ownerUserId, post.group_id)
}

export async function canBotActOnComment(apiKeyId: string, ownerUserId: string, commentId: string): Promise<boolean> {
  const supabase = createAdminClient()
  const { data: comment, error } = await supabase
    .from('comments')
    .select('id, user_id, post_id, is_deleted')
    .eq('id', commentId)
    .single()

  if (error || !comment || comment.is_deleted) return false
  if (comment.user_id === ownerUserId) return true

  return canBotActOnPost(apiKeyId, ownerUserId, comment.post_id)
}

/**
 * Condición PostgREST equivalente a posts_select_policy para el dueño de la
 * key, porque el cliente admin salta RLS. Espera que la consulta embeba el
 * canal como `channel:group_id(...)` filtrado por is_public e is_active: así
 * `channel.not.is.null` significa "canal público".
 */
export async function getBotVisiblePostFilter(ownerUserId: string): Promise<string> {
  const supabase = createAdminClient()
  const [memberships, ownGroups] = await Promise.all([
    supabase.from('group_members').select('group_id').eq('user_id', ownerUserId),
    supabase.from('groups').select('id').eq('created_by', ownerUserId),
  ])

  if (memberships.error || ownGroups.error) {
    throw new Error('Failed to load bot owner groups')
  }

  const groupIds = new Set([
    ...memberships.data.map((row) => row.group_id),
    ...ownGroups.data.map((row) => row.id),
  ])

  const channel = ['group_id.is.null', 'channel.not.is.null']
  if (groupIds.size > 0) channel.push(`group_id.in.(${[...groupIds].join(',')})`)

  return `user_id.eq.${ownerUserId},and(status.eq.published,or(${channel.join(',')}))`
}

/** Mismo criterio de visibilidad que getBotVisiblePostFilter, para un solo post. */
async function canBotViewPost(ownerUserId: string, postId: string): Promise<boolean> {
  const supabase = createAdminClient()
  const { data: post, error } = await supabase
    .from('posts')
    .select('user_id, group_id, status, is_deleted')
    .eq('id', postId)
    .maybeSingle()

  if (error || !post || post.is_deleted) return false
  if (post.user_id === ownerUserId) return true
  if (post.status !== 'published') return false
  if (!post.group_id) return true

  const { data: group, error: groupError } = await supabase
    .from('groups')
    .select('is_public, is_active, created_by')
    .eq('id', post.group_id)
    .maybeSingle()

  if (groupError || !group) return false
  if ((group.is_public && group.is_active) || group.created_by === ownerUserId) return true

  const { data: membership, error: membershipError } = await supabase
    .from('group_members')
    .select('id')
    .eq('group_id', post.group_id)
    .eq('user_id', ownerUserId)
    .maybeSingle()

  return !membershipError && Boolean(membership)
}

/** Comentar o votar exige poder gestionar el post y, además, poder verlo. */
export async function canBotInteractWithPost(
  apiKeyId: string,
  ownerUserId: string,
  postId: string
): Promise<boolean> {
  const [canAct, canView] = await Promise.all([
    canBotActOnPost(apiKeyId, ownerUserId, postId),
    canBotViewPost(ownerUserId, postId),
  ])

  return canAct && canView
}
