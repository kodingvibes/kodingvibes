'use client'

import PostCard from '@/components/PostCard'
import ChannelRail from '@/components/ChannelRail'
import { SwapMotion } from '@/components/motion/SwapMotion'
import SortTabs from '@/components/SortTabs'
import { createClient } from '@/lib/supabase/client'
import { Link } from '@/i18n/navigation'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Tables } from '@/types/database'
import type { FeedSort } from '@/lib/public-data'

export interface HomePost {
  id: string
  title: string
  content: string | null
  image_url: string | null
  vote_count: number
  created_at: string
  user_id: string
  is_deleted: boolean
  status: string
  tags: string[] | null
  group_id: string | null
  is_bot_post: boolean
  bot_name: string | null
  comments_count: number
  users: {
    name: string | null
    username: string | null
    avatar_url: string | null
  } | null
  groups?: { name: string; slug: string; color: string; icon_url?: string | null } | null
}

type Group = Tables<'groups'>

interface HomeFeedProps {
  posts: HomePost[]
  groups: Group[]
  selectedGroup: Group | null
  tagStylesByKey: Record<string, { name: string; color: string }>
  activeChannelSlug: string | null
  sort: FeedSort
  page: number
  hasMore: boolean
}

// Order and page live in the URL rather than in component state, so both the
// tabs and the older posts are reachable without JavaScript.
const feedHref = (channelSlug: string | null, sort: FeedSort, page: number = 1) => {
  const query = new URLSearchParams()
  if (channelSlug) query.set('channel', channelSlug)
  if (sort !== 'recent') query.set('sort', sort)
  if (page > 1) query.set('page', String(page))

  const search = query.toString()
  return search ? `/?${search}` : '/'
}

export default function HomeFeed({
  posts,
  groups,
  selectedGroup,
  tagStylesByKey,
  activeChannelSlug,
  sort,
  page,
  hasMore,
}: HomeFeedProps) {
  // undefined while the session is still unknown.
  const [currentUserId, setCurrentUserId] = useState<string | null | undefined>(undefined)
  const [isAdmin, setIsAdmin] = useState(false)
  const [loadedVotes, setLoadedVotes] = useState<{
    posts: HomePost[]
    values: Record<string, number>
  } | null>(null)

  // Auth-aware affordances (owner/admin menu) are a progressive enhancement:
  // the feed renders identically without them.
  useEffect(() => {
    let cancelled = false

    const loadCurrentUser = async () => {
      let user: { id: string; is_admin?: boolean } | null = null

      try {
        // One cookie-backed request answers both who is signed in and whether
        // they are an admin.
        const response = await fetch('/api/session', { credentials: 'same-origin' })
        if (response.ok) {
          const payload = (await response.json()) as {
            user?: { id: string; is_admin?: boolean } | null
          }
          user = payload.user ?? null
        }
      } catch {
        // Unauthenticated or offline: keep the anonymous rendering.
      }

      if (cancelled) return
      setCurrentUserId(user?.id ?? null)
      setIsAdmin(Boolean(user?.is_admin))
    }

    loadCurrentUser()

    return () => {
      cancelled = true
    }
  }, [])

  // One query for the votes of the whole page instead of one per card.
  useEffect(() => {
    if (currentUserId === undefined) return

    let cancelled = false

    const loadVotes = async () => {
      const values: Record<string, number> = {}

      if (currentUserId && posts.length > 0) {
        const { data, error } = await createClient()
          .from('votes')
          .select('post_id, value')
          .eq('user_id', currentUserId)
          .in('post_id', posts.map((post) => post.id))

        if (error) console.error('Error fetching votes:', error)
        for (const vote of data ?? []) values[vote.post_id] = vote.value
      }

      if (!cancelled) setLoadedVotes({ posts, values })
    }

    loadVotes()

    return () => {
      cancelled = true
    }
  }, [currentUserId, posts])

  return (
    <main className="mx-auto grid max-w-6xl grid-cols-1 gap-x-12 gap-y-6 px-4 pb-32 pt-6 sm:px-6 lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:px-8 lg:pb-16 lg:pt-10">
      <ChannelRail
        channels={groups}
        activeSlug={activeChannelSlug}
        hrefFor={(slug) => feedHref(slug, sort)}
      />

      <div className="min-w-0">
        <header className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
          <SwapMotion id={activeChannelSlug ?? ''}>
            <h1 className="font-display text-xl font-semibold leading-tight sm:text-2xl">
              {selectedGroup ? selectedGroup.name : 'Programar con IA, en español'}
            </h1>
            {!selectedGroup && (
              <p className="mt-2 text-muted-foreground">
                Prompts, herramientas y proyectos que comparte la comunidad.
              </p>
            )}
            {selectedGroup && (
              <Link
                href={`/channel/${selectedGroup.slug}`}
                className="mt-2 inline-block text-sm font-semibold text-primary hover:underline"
              >
                Ver la página del canal
              </Link>
            )}
          </SwapMotion>
          <SortTabs sort={sort} hrefFor={(value) => feedHref(activeChannelSlug, value)} />
        </header>

        <div id="posts" className="feed-list scroll-mt-20">
          <SwapMotion id={`${activeChannelSlug} ${sort} ${page}`}>
          {posts.length > 0 ? (
            posts.map((post, index) => (
              <PostCard
                key={post.id}
                post={post}
                currentUserId={currentUserId ?? null}
                isAdmin={isAdmin}
                initialUserVote={loadedVotes?.values[post.id] ?? null}
                votesReady={loadedVotes?.posts === posts}
                priority={index === 0}
                featured={index === 0 && page === 1}
                showChannel={!selectedGroup}
                tagStylesByKey={tagStylesByKey}
              />
            ))
          ) : (
            <div className="py-16">
              <p className="text-lg font-semibold">
                {page > 1 ? 'No hay más posts' : 'Este canal todavía no tiene posts'}
              </p>
              {page === 1 && (
                <Link
                  href={`/submit${selectedGroup ? `?channel=${selectedGroup.id}` : ''}`}
                  className="btn btn-primary mt-4"
                >
                  Publicar el primero
                </Link>
              )}
            </div>
          )}
          </SwapMotion>
        </div>

        {(page > 1 || hasMore) && (
          <nav aria-label="Páginas de posts" className="mt-6 flex items-center justify-between gap-4">
            {page > 1 ? (
              <Link href={feedHref(activeChannelSlug, sort, page - 1)} rel="prev" className="btn btn-outline">
                <ArrowLeft className="h-4 w-4" />
                Anterior
              </Link>
            ) : (
              <span />
            )}
            <span className="text-sm text-muted-foreground">Página {page}</span>
            {hasMore ? (
              <Link
                href={`${feedHref(activeChannelSlug, sort, page + 1)}#posts`}
                rel="next"
                className="btn btn-outline"
              >
                Siguiente
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </div>
    </main>
  )
}
