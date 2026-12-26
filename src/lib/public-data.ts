import { unstable_cache } from 'next/cache'
import { createPublicClient } from './supabase/public'
import type { Tables } from '@/types/database'

/**
 * Cached loaders for the public feed.
 *
 * Why this exists: the home page has to query Supabase to render on the server
 * (that is what makes it readable without JavaScript). Doing that per request
 * means four round-trips per visit for data that changes a few times an hour.
 *
 * `export const revalidate` would NOT have helped on its own — the home route
 * reads `searchParams` for `?channel=`, and `searchParams` (like `cookies()`)
 * forces dynamic rendering, so the route is never in the static cache. The Data
 * Cache that `unstable_cache` writes to is independent of the route's
 * static/dynamic nature, so it works here.
 *
 * A note on `?channel=`: filtering server-side is intentional. The previous
 * client-side implementation fetched every post and filtered in the browser;
 * with the server render that has to happen here, or the page would show all
 * channels while claiming to show one. Cached lookups below mean filtering a
 * channel costs a cache hit, not a new query.
 */

export const PUBLIC_REVALIDATE_SECONDS = 60

export const POSTS_CACHE_TAG = 'public-posts'
export const GROUPS_CACHE_TAG = 'public-groups'

export type Group = Tables<'groups'>

export type GroupTagRow = {
  group_id: string
  name: string
  color: string
}

export type FeedSort = 'recent' | 'popular'

export const FEED_PAGE_SIZE = 30

/**
 * Cards show 280 characters at most, so the feed never carries full bodies. It
 * must stay above that number: PostCard adds its ellipsis and the "leer más"
 * link only when the text it receives is longer than its preview.
 */
const FEED_CONTENT_MAX = 300

export type PostRow = Pick<
  Tables<'posts'>,
  | 'id'
  | 'title'
  | 'content'
  | 'image_url'
  | 'vote_count'
  | 'created_at'
  | 'user_id'
  | 'is_deleted'
  | 'status'
  | 'tags'
  | 'group_id'
  | 'is_bot_post'
  | 'bot_name'
> & {
  users: {
    name: string | null
    username: string | null
    avatar_url: string | null
  } | null
  comments?: { count: number }[] | null
  groups?: { name: string; slug: string; color: string } | null
}

export type FeedPage = {
  posts: PostRow[]
  hasMore: boolean
}

const POST_COLUMNS = `
  id, title, content, image_url, vote_count, created_at, user_id, is_deleted,
  status, tags, group_id, is_bot_post, bot_name,
  users:user_id (name, username, avatar_url)
`

const POST_SELECT = `
  ${POST_COLUMNS},
  comments:comments (count)
`

const HERO_SELECT = `
  ${POST_COLUMNS},
  groups:group_id (name, slug, color)
`

const truncateContent = (post: PostRow): PostRow => ({
  ...post,
  content: post.content ? post.content.slice(0, FEED_CONTENT_MAX) : null,
})

/**
 * The cached loaders throw on a failed query, because `unstable_cache` would
 * otherwise store the empty result (a rejected call is not stored, and a failed
 * background refresh keeps the previous entry). This turns a cold miss that
 * fails into an empty list for that one request instead of a 500.
 */
const withFallback = <Args extends unknown[], T>(
  load: (...args: Args) => Promise<T>,
  fallback: T
) => async (...args: Args): Promise<T> => {
  try {
    return await load(...args)
  } catch (error) {
    console.error('Error loading public data:', error)
    return fallback
  }
}

/**
 * Active channels. Same for every visitor, so cached.
 */
export const getActiveGroups = withFallback(unstable_cache(
  async (): Promise<Group[]> => {
    const supabase = createPublicClient()
    const { data, error } = await supabase
      .from('groups')
      .select('*')
      .eq('is_active', true)
      .order('post_count', { ascending: false })

    if (error) throw error
    return (data ?? []) as Group[]
  },
  ['public-active-groups'],
  { revalidate: PUBLIC_REVALIDATE_SECONDS, tags: [GROUPS_CACHE_TAG] }
), [])

/**
 * One page of published, non-deleted posts. Channel, order and page are all part
 * of the cache key: sorting has to happen in the query, because sorting a
 * bounded page in the browser would hide posts that belong at the top.
 */
export const getFeedPosts = withFallback(unstable_cache(
  async (groupId: string | null, sort: FeedSort, page: number): Promise<FeedPage> => {
    const supabase = createPublicClient()

    let query = supabase
      .from('posts')
      .select(POST_SELECT)
      .eq('is_deleted', false)
      .eq('status', 'published')
      .gte('vote_count', 0)

    if (groupId) {
      query = query.eq('group_id', groupId)
    }

    if (sort === 'popular') {
      query = query.order('vote_count', { ascending: false })
    }

    // One extra row tells whether there is another page without a count query.
    const from = (page - 1) * FEED_PAGE_SIZE
    const { data, error } = await query
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, from + FEED_PAGE_SIZE)

    if (error) throw error
    const rows = (data ?? []) as unknown as PostRow[]

    return {
      posts: rows.slice(0, FEED_PAGE_SIZE).map(truncateContent),
      hasMore: rows.length > FEED_PAGE_SIZE,
    }
  },
  ['public-feed-page'],
  { revalidate: PUBLIC_REVALIDATE_SECONDS, tags: [POSTS_CACHE_TAG] }
), { posts: [], hasMore: false } as FeedPage)

/**
 * Top-voted posts of the last month, for the hero carousel.
 *
 * The month window is computed per call and is NOT a cache key input, so a
 * cached entry can be up to PUBLIC_REVALIDATE_SECONDS old in its boundary. At a
 * 60-second window against a month of data that is irrelevant, and it keeps the
 * key stable instead of spawning a new entry every minute.
 */
export const getHeroPosts = withFallback(unstable_cache(
  async (): Promise<PostRow[]> => {
    const supabase = createPublicClient()

    const oneMonthAgo = new Date()
    oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1)

    const { data, error } = await supabase
      .from('posts')
      .select(HERO_SELECT)
      .eq('is_deleted', false)
      .eq('status', 'published')
      .gte('vote_count', 1)
      .gte('created_at', oneMonthAgo.toISOString())
      .order('vote_count', { ascending: false })
      .limit(5)

    if (error) throw error
    return ((data ?? []) as unknown as PostRow[]).map(truncateContent)
  },
  ['public-hero-posts'],
  { revalidate: PUBLIC_REVALIDATE_SECONDS, tags: [POSTS_CACHE_TAG] }
), [])

/**
 * Tag colours for the channels present in a feed. Keyed by Group id.
 */
export const getGroupTags = withFallback(unstable_cache(
  async (groupIds: string[]): Promise<GroupTagRow[]> => {
    if (groupIds.length === 0) return []

    const supabase = createPublicClient()
    const { data, error } = await supabase
      .from('group_tags')
      .select('group_id, name, color')
      .in('group_id', groupIds)

    if (error) throw error
    return (data ?? []) as GroupTagRow[]
  },
  ['public-group-tags'],
  { revalidate: PUBLIC_REVALIDATE_SECONDS, tags: [GROUPS_CACHE_TAG] }
), [])
