'use client'

import { memo, useRef, useState } from 'react'
import { AutoHeight } from './motion/AutoHeight'
import { FadeImage } from './motion/FadeImage'
import { useGlitchReveal } from './motion/useGlitchReveal'
import { Link } from '@/i18n/navigation'
import VoteButtons from './VoteButtons'
import PostActions from './PostActions'
import { ChannelIcon, UserAvatar } from './ui/Avatar'
import { MessageSquare, Bot } from 'lucide-react'
import { getPublicProfileHref } from '@/lib/profile'
import { plural, stripMarkdown, timeAgo } from '@/lib/format'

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
  groups?: { name: string; slug: string; color: string; icon_url?: string | null } | null
}

interface PostCardProps {
  post: Post
  onDelete?: () => void
  currentUserId?: string | null
  isAdmin?: boolean
  tagStylesByKey?: Record<string, { name: string; color: string }>
  priority?: boolean
  /** Imagen a todo el ancho, para el primer post de la lista. */
  featured?: boolean
  /** Se oculta dentro de la página del propio canal. */
  showChannel?: boolean
  /** The viewer's vote, when the parent loads it for the whole list. */
  initialUserVote?: number | null
  /** false while the parent is still loading `initialUserVote`. */
  votesReady?: boolean
}

const normalizeTagValue = (value: string) => value.toLowerCase().trim().replace(/\s+/g, '-')

const EXCERPT_LENGTH = 220

function PostCard({
  post,
  onDelete,
  currentUserId = null,
  isAdmin = false,
  tagStylesByKey,
  priority = false,
  featured = false,
  showChannel = true,
  initialUserVote,
  votesReady,
}: PostCardProps) {
  const [deleted, setDeleted] = useState(false)
  const articleRef = useRef<HTMLElement>(null)
  useGlitchReveal(articleRef)

  const botName = post.is_bot_post ? post.bot_name?.trim() : null
  const author = botName || `@${post.users?.username || post.users?.name || 'anónimo'}`
  const postHref = `/post/${post.id}`

  const handleDeleted = () => {
    setDeleted(true)
    onDelete?.()
  }

  const text = stripMarkdown(post.content ?? '')
  const excerpt = text.length > EXCERPT_LENGTH ? `${text.slice(0, EXCERPT_LENGTH).trimEnd()}…` : text

  const image = post.image_url && (
    <div
      // Las capas de color del glitch repiten la imagen (ver globals.css).
      style={{ '--glitch-image': `url(${JSON.stringify(post.image_url)})` } as React.CSSProperties}
      className={`glitch-image pointer-events-none relative aspect-[1200/630] overflow-hidden rounded-xl bg-muted ${
        featured ? 'mt-4' : 'mt-3 sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:mt-0 sm:self-start'
      }`}
    >
      <FadeImage
        src={post.image_url}
        alt=""
        width={1200}
        height={630}
        priority={priority}
        className="h-full w-full object-cover"
      />
    </div>
  )

  if (post.is_deleted || deleted) {
    return (
      <AutoHeight id="eliminado">
        <article className="border-b border-border py-5 text-sm text-muted-foreground">
          Este post ha sido eliminado
        </article>
      </AutoHeight>
    )
  }

  return (
    <AutoHeight id="post">
    {/* El enlace del título cubre toda la fila (after:inset-0). Los demás
        controles van en z-10 para quedar por encima. */}
    <article ref={articleRef} className="glitch-post group relative border-b border-border py-5 sm:py-6">
      <div className="mb-2 flex items-center gap-2 text-sm text-muted-foreground">
        {showChannel && post.groups && (
          <Link
            href={`/channel/${post.groups.slug}`}
            prefetch={false}
            className="relative z-10 inline-flex min-w-0 shrink-[8] items-center gap-2 font-semibold text-foreground hover:underline"
          >
            <ChannelIcon channel={post.groups} size={22} />
            <span className="truncate">{post.groups.name}</span>
          </Link>
        )}
        <Link
          href={getPublicProfileHref(post.users?.username, post.user_id)}
          prefetch={false}
          className="relative z-10 inline-flex min-w-0 items-center gap-1.5 transition-colors hover:text-foreground active:text-foreground"
        >
          {(!showChannel || !post.groups) && <UserAvatar name={author} src={post.users?.avatar_url} size={22} />}
          <span className="truncate">{author}</span>
        </Link>
        {post.is_bot_post && (
          <span className="inline-flex items-center gap-1 text-xs" title="Publicado por un bot">
            <Bot className="h-3.5 w-3.5" aria-hidden />
            bot
          </span>
        )}
        <time dateTime={post.created_at} className="flex-shrink-0 whitespace-nowrap" suppressHydrationWarning>
          {timeAgo(post.created_at)}
        </time>
        <div className="relative z-10 -my-1 ml-auto">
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

      <div className={image && !featured ? 'sm:grid sm:grid-cols-[minmax(0,1fr)_13rem] sm:gap-x-6' : ''}>
        <div className="min-w-0">
          {/* Un <a> real: sin JavaScript sigue llevando al post. */}
          <h2
            className={`font-semibold leading-snug text-foreground transition-colors group-hover:text-primary ${
              featured ? 'text-2xl' : 'text-lg'
            }`}
          >
            <Link href={postHref} prefetch={false} className="transition-colors after:absolute after:inset-0 active:text-primary">
              {post.title}
            </Link>
          </h2>
          {excerpt && <p className="mt-1.5 line-clamp-2 max-w-[68ch] text-muted-foreground">{excerpt}</p>}
        </div>

        {image}

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="relative z-10">
            <VoteButtons
              postId={post.id}
              initialVotes={post.vote_count}
              initialUserVote={initialUserVote}
              ready={votesReady}
            />
          </div>
          <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            <MessageSquare className="h-4 w-4" aria-hidden />
            {plural(post.comments_count || 0, 'comentario')}
          </span>
          {post.tags && post.tags.length > 0 && (
            <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground" aria-label="Etiquetas">
              {post.tags.map((tag) => {
                const style = tagStylesByKey?.[`${post.group_id ?? 'global'}:${normalizeTagValue(tag)}`]
                return (
                  <li key={tag} className="inline-flex items-center gap-1.5">
                    {style && (
                      <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: style.color }} />
                    )}
                    {style?.name || `#${tag}`}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </article>
    </AutoHeight>
  )
}

export default memo(PostCard)
