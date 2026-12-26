'use client'

import { memo, useState } from 'react'
import Image from 'next/image'
import { Link, useRouter } from '@/i18n/navigation'
import VoteButtons from './VoteButtons'
import PostActions from './PostActions'
import MarkdownContent from './MarkdownContent'
import { MessageSquare, Clock, Bot } from 'lucide-react'
import { getPublicProfileHref } from '@/lib/profile'

interface Post {
  id: string
  title: string
  content: string | null
  image_url: string | null
  vote_count: number
  created_at: string
  user_id: string
  is_deleted: boolean
  tags: string[] | null
  group_id: string | null
  is_bot_post: boolean
  bot_name: string | null
  users: {
    name: string | null
    username: string | null
    avatar_url?: string | null
  } | null
  comments_count?: number
}

interface PostCardProps {
  post: Post
  onDelete?: () => void
  currentUserId?: string | null
  isAdmin?: boolean
  tagStylesByKey?: Record<string, { name: string; color: string }>
  priority?: boolean
  /** The viewer's vote, when the parent loads it for the whole list. */
  initialUserVote?: number | null
  /** false while the parent is still loading `initialUserVote`. */
  votesReady?: boolean
}

const normalizeTagValue = (value: string) => value.toLowerCase().trim().replace(/\s+/g, '-')

// Formatting is locale-independent on purpose: this component is rendered on
// the server into the initial HTML, and a date formatted on the server for a
// different timezone would mismatch on hydration. Both sides compute the same
// string here, so there is no mismatch to fix up.
const formatDate = (dateString: string) => {
  const date = new Date(dateString)
  const now = new Date()
  const diff = now.getTime() - date.getTime()

  const hours = Math.floor(diff / (1000 * 60 * 60))
  const days = Math.floor(hours / 24)

  if (days > 0) return `hace ${days} día${days > 1 ? 's' : ''}`
  if (hours > 0) return `hace ${hours} hora${hours > 1 ? 's' : ''}`
  return 'hace unos minutos'
}

function PostCard({
  post,
  onDelete,
  currentUserId = null,
  isAdmin = false,
  tagStylesByKey,
  priority = false,
  initialUserVote,
  votesReady,
}: PostCardProps) {
  const router = useRouter()
  const [deleted, setDeleted] = useState(false)

  const displayAuthor =
    post.is_bot_post && post.bot_name?.trim()
      ? post.bot_name.trim()
      : `@${post.users?.username || post.users?.name || 'anónimo'}`

  const displayAvatarInitial =
    (post.is_bot_post && post.bot_name?.trim()
      ? post.bot_name.trim()
      : post.users?.username || post.users?.name || 'A')
      .charAt(0)
      .toUpperCase()

  const displayAvatarUrl = post.users?.avatar_url || null
  const profileHref = getPublicProfileHref(post.users?.username, post.user_id)
  const postHref = `/post/${post.id}`

  if (post.is_deleted || deleted) {
    return (
      <article className="bg-muted/50 border border-border rounded-xl p-4 text-center text-muted-foreground">
        <p>Este post ha sido eliminado</p>
      </article>
    )
  }

  const handleDeleted = () => {
    setDeleted(true)
    onDelete?.()
  }

  const handleCardClick = (e: React.MouseEvent) => {
    // Evitar navegación si se hizo clic en botones de acción o votos
    const target = e.target as HTMLElement
    if (
      target.closest('button') ||
      target.closest('[data-no-navigate]') ||
      target.closest('a')
    ) {
      return
    }
    router.push(postHref)
  }

  const hasImage = !!post.image_url

  const PREVIEW_MAX = 280
  const contentText = post.content ?? ''
  const previewContent = hasImage
    ? ''
    : contentText.length > PREVIEW_MAX
      ? contentText.slice(0, PREVIEW_MAX).trimEnd() + '…'
      : contentText

  return (
    <article
      onClick={handleCardClick}
      className={`group relative border border-border rounded-xl overflow-hidden cursor-pointer hover:shadow-xl hover:border-primary/30 transition-all duration-300 animate-slide-up ${
        hasImage ? 'min-h-[180px]' : ''
      }`}
    >
      {/* Background image with blur effect */}
      {hasImage && (
        <>
          {/* An <Image> and not a CSS background: those are never lazy-loaded. */}
          <Image
            src={post.image_url!}
            alt=""
            aria-hidden
            fill
            sizes="100vw"
            priority={priority}
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
          <div className="absolute inset-0 backdrop-blur-md bg-gradient-to-br from-black/70 via-black/60 to-black/80" />
        </>
      )}

      {/* Content */}
      <div className={`relative flex ${hasImage ? 'text-white' : 'bg-card text-foreground'}`}>
        {/* Vote section */}
        <div className={`p-3 flex items-center ${hasImage ? 'bg-black/20' : 'bg-muted/50'}`} data-no-navigate>
          <VoteButtons
            postId={post.id}
            initialVotes={post.vote_count}
            initialUserVote={initialUserVote}
            ready={votesReady}
          />
        </div>

        {/* Content section */}
        <div className="flex-1 p-4">
          <div className="flex items-center justify-between mb-2">
            <div className={`flex items-center gap-2 text-xs ${hasImage ? 'text-white/80' : 'text-muted-foreground'}`}>
              <Link
                href={profileHref}
                prefetch={false}
                data-no-navigate
                className={`inline-flex items-center gap-2 rounded-md transition-opacity hover:opacity-90 ${
                  hasImage ? 'text-white' : 'text-foreground/80'
                }`}
              >
                {displayAvatarUrl ? (
                  <Image
                    src={displayAvatarUrl}
                    alt=""
                    width={24}
                    height={24}
                    className="w-6 h-6 rounded-full object-cover"
                  />
                ) : (
                  <span className={`w-6 h-6 rounded-full flex items-center justify-center font-semibold text-[10px] ${
                    hasImage
                      ? 'bg-white/20 text-white'
                      : 'bg-gradient-to-br from-indigo-500 to-purple-600 text-white'
                  }`}>
                    {displayAvatarInitial}
                  </span>
                )}
                <span className={`font-medium ${hasImage ? 'text-white' : 'text-foreground/80'}`}>
                  {displayAuthor}
                </span>
              </Link>
              {post.is_bot_post && (
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${
                  hasImage 
                    ? 'bg-emerald-500/30 text-emerald-200' 
                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                }`}>
                  <Bot className="h-3 w-3" />
                  bot
                </span>
              )}
              <span>•</span>
              <span className="flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {formatDate(post.created_at)}
              </span>
            </div>
            
            <div data-no-navigate>
              <PostActions 
                postId={post.id}
                userId={post.user_id}
                currentUserId={currentUserId}
                createdAt={post.created_at}
                isDeleted={post.is_deleted}
                isAdmin={isAdmin}
                onDelete={handleDeleted}
              />
            </div>
          </div>

          {/* Tags sobre el título */}
          {post.tags && post.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-2">
              {post.tags.map((tagValue) => {
                const normalizedTag = normalizeTagValue(tagValue)
                const tagKey = `${post.group_id ?? 'global'}:${normalizedTag}`
                const tagMeta = tagStylesByKey?.[tagKey]

                return (
                  <span
                    key={tagValue}
                    className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium text-white"
                    style={{ backgroundColor: tagMeta?.color || '#6b7280' }}
                  >
                    {tagMeta?.name || tagValue}
                  </span>
                )
              })}
            </div>
          )}
          
          {/*
            The title is a real <a> pointing at the post, not just an h2 with an
            onClick handler: without it, a client that never runs the click
            handler (no JS, terminal browser, crawler) has no way to reach the
            post itself.
          */}
          <h2 className={`text-lg font-semibold mb-2 transition-colors ${
            hasImage 
              ? 'text-white group-hover:text-white/90' 
              : 'text-foreground group-hover:text-primary'
          }`}>
            <Link href={postHref} prefetch={false} data-no-navigate className="hover:underline">
              {post.title}
            </Link>
          </h2>

          {/* Post image preview */}
          {hasImage && (
            <div className="mb-3 overflow-hidden rounded-lg border border-white/20">
              <Image
                src={post.image_url!}
                alt={post.title}
                width={600}
                height={400}
                priority={priority}
                className="w-full max-h-60 object-cover group-hover:scale-105 transition-transform duration-500"
              />
            </div>
          )}

          {/* Text preview (only when there's no image) */}
          {!hasImage && previewContent && (
            <div
              data-no-navigate
              className="mb-3 text-sm leading-relaxed line-clamp-[10] text-foreground/80"
            >
              <MarkdownContent content={previewContent} />
              {contentText.length > PREVIEW_MAX && (
                <Link
                  href={postHref}
                  prefetch={false}
                  data-no-navigate
                  className="text-primary hover:underline font-medium"
                  onClick={(e) => e.stopPropagation()}
                >
                  leer más...
                </Link>
              )}
            </div>
          )}

          <div className={`flex items-center gap-4 text-sm ${hasImage ? 'text-white/70' : 'text-muted-foreground'}`}>
            <Link
              href={postHref}
              prefetch={false}
              data-no-navigate
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full transition-colors ${
                hasImage 
                  ? 'hover:bg-white/10' 
                  : 'hover:bg-muted'
              }`}
            >
              <MessageSquare className="h-4 w-4" />
              <span>{post.comments_count || 0} comentarios</span>
            </Link>
          </div>
        </div>
      </div>
    </article>
  )
}

export default memo(PostCard)
