import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { setRequestLocale } from 'next-intl/server'
import Image from 'next/image'
import { Link } from '@/i18n/navigation'
import VoteButtons from '@/components/VoteButtons'
import CommentSection from '@/components/CommentSection'
import MarkdownContent from '@/components/MarkdownContent'
import PostActions from '@/components/PostActions'
import { getYouTubeEmbedUrl, getYouTubeEmbedUrlFromThumbnail } from '@/lib/youtube'
import { Bot } from 'lucide-react'
import { ChannelIcon, UserAvatar } from '@/components/ui/Avatar'
import { timeAgo } from '@/lib/format'
import type { Metadata } from 'next'
import { getPublicProfileHref } from '@/lib/profile'

interface PostPageProps {
  params: Promise<{
    locale: string
    id: string
  }>
}

// Per request: generateMetadata and the page share one client and one query.
const getSupabase = cache(createClient)

const getPost = cache(async (id: string) => {
  const supabase = await getSupabase()
  const { data } = await supabase
    .from('posts')
    .select(`
      *,
      users:user_id (name, username, avatar_url),
      groups:group_id (name, slug, color, icon_url)
    `)
    .eq('id', id)
    .eq('is_deleted', false)
    .maybeSingle()

  return data
})

export async function generateMetadata({ params }: PostPageProps): Promise<Metadata> {
  const { locale, id } = await params
  const postUrl = `https://www.kodingvibes.com/${locale}/post/${id}`
  
  try {
    // Fetch post data for metadata
    const post = await getPost(id)
    
    if (!post) {
      return {
        title: 'Post no encontrado | KodingVibes',
        description: 'El post que buscas no existe o ha sido eliminado.',
      }
    }
    
    // Extract description from content (first 160 chars)
    const description = post.content 
      ? post.content.replace(/[#*_`\[\]()]/g, '').substring(0, 160) + '...'
      : 'Lee este post en KodingVibes, la comunidad de desarrolladores en español.'
    
    // Build keywords from tags if available
    const keywords = post.tags 
      ? ['desarrollo', 'programación', 'comunidad', ...post.tags]
      : ['desarrollo', 'programación', 'comunidad', 'IA', 'código']
    
    // Get author name
    const authorName = post.users?.name || post.users?.username || 'KodingVibes'
    
    // The image is built from the post itself; v busts the caches of social networks.
    const ogImageUrl = `https://www.kodingvibes.com/api/og?id=${encodeURIComponent(id)}&v=5`
    
    return {
      title: `${post.title} | KodingVibes`,
      description,
      keywords,
      authors: [{ name: authorName }],
      openGraph: {
        title: post.title,
        description,
        type: 'article',
        url: postUrl,
        siteName: 'KodingVibes',
        locale: 'es_ES',
        publishedTime: post.created_at,
        modifiedTime: post.edited_at || post.created_at,
        authors: [authorName],
        images: [{
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: post.title,
        }],
      },
      twitter: {
        card: 'summary_large_image',
        title: post.title,
        description,
        images: [ogImageUrl],
        creator: '@kodingvibes',
      },
      alternates: {
        canonical: postUrl,
      },
    }
  } catch (error) {
    console.error('Error generating metadata:', error)
    // Fallback metadata
    return {
      title: 'KodingVibes',
      description: 'Comunidad de desarrolladores',
    }
  }
}

export default async function PostPage({ params }: PostPageProps) {
  const { locale, id } = await params
  // Without this the server-rendered links fall back to the default locale.
  setRequestLocale(locale)
  const supabase = await getSupabase()

  const [post, { data: { user } }] = await Promise.all([
    getPost(id),
    supabase.auth.getUser(),
  ])

  if (!post) {
    notFound()
  }

  const [profile, tags, vote] = await Promise.all([
    user
      ? supabase.from('users').select('is_admin').eq('id', user.id).single()
      : null,
    post.group_id
      ? supabase.from('group_tags').select('*').eq('group_id', post.group_id)
      : null,
    user
      ? supabase
          .from('votes')
          .select('value')
          .eq('post_id', post.id)
          .eq('user_id', user.id)
          .maybeSingle()
      : null,
  ])

  const currentUserId = user?.id ?? null
  const channel = post.groups
  const isAdmin = Boolean(profile?.data?.is_admin)
  const groupTags: Array<{ id: string; name: string; color: string }> = tags?.data ?? []

  const displayAuthor =
    post.is_bot_post && post.bot_name?.trim()
      ? post.bot_name.trim()
      : `@${post.users?.username || post.users?.name || 'anónimo'}`

  const profileHref = getPublicProfileHref(post.users?.username, post.user_id)
  const videoEmbedUrl =
    (post.video_url ? getYouTubeEmbedUrl(post.video_url) : null) ||
    (post.image_url ? getYouTubeEmbedUrlFromThumbnail(post.image_url) : null)

  return (
    <main className="mx-auto max-w-3xl px-4 pb-32 pt-6 sm:px-6 sm:pb-16 sm:pt-10">
      <article>
        {channel && (
          <Link
            href={`/channel/${channel.slug}`}
            className="inline-flex items-center gap-2.5 text-sm font-semibold hover:underline"
          >
            <ChannelIcon channel={channel} size={28} />
            {channel.name}
          </Link>
        )}

        <h1 className="mt-4 text-3xl font-bold leading-tight tracking-tight sm:text-4xl">{post.title}</h1>

        <div className="mt-4 flex items-center gap-3 text-sm text-muted-foreground">
          <Link
            href={profileHref}
            className="inline-flex min-w-0 items-center gap-2 font-semibold text-foreground hover:underline"
          >
            <UserAvatar name={displayAuthor} src={post.users?.avatar_url} size={32} />
            <span className="truncate">{displayAuthor}</span>
          </Link>
          {post.is_bot_post && (
            <span className="inline-flex items-center gap-1">
              <Bot className="h-4 w-4" aria-hidden />
              bot
            </span>
          )}
          <time dateTime={post.created_at}>{timeAgo(post.created_at)}</time>
          {post.edited_at && <span>editado</span>}
          <div className="ml-auto">
            <PostActions
              postId={post.id}
              userId={post.user_id}
              currentUserId={currentUserId}
              isAdmin={isAdmin}
              createdAt={post.created_at}
              isDeleted={post.is_deleted}
              status={post.status as 'draft' | 'published'}
            />
          </div>
        </div>

        {videoEmbedUrl ? (
          <iframe
            src={videoEmbedUrl}
            title={post.title}
            loading="lazy"
            className="mt-6 aspect-video w-full rounded-xl bg-muted"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        ) : post.image_url && (
          // Hueco de tamaño fijo: al llegar la imagen no se mueve el texto.
          <div className="mt-6 aspect-[1200/630] max-h-[32rem] w-full overflow-hidden rounded-xl bg-muted">
            <Image src={post.image_url} alt="" width={1200} height={630} priority className="h-full max-h-[32rem] w-full object-contain" />
          </div>
        )}

        {post.content && (
          <div className="mt-6">
            <MarkdownContent content={post.content} className="prose-base" />
          </div>
        )}

        {post.tags && post.tags.length > 0 && (
          <ul aria-label="Etiquetas" className="mt-6 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            {post.tags.map((tagValue) => {
              const groupTag = groupTags.find(
                (tag) => tag.name.toLowerCase().replace(/\s+/g, '-') === tagValue
              )
              return (
                <li key={tagValue} className="inline-flex items-center gap-1.5">
                  {groupTag && (
                    <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: groupTag.color }} />
                  )}
                  {groupTag?.name || `#${tagValue}`}
                </li>
              )
            })}
          </ul>
        )}

        <div className="mt-6 border-b border-border pb-8">
          <VoteButtons
            postId={post.id}
            initialVotes={post.vote_count}
            initialUserVote={vote?.data?.value ?? null}
          />
        </div>
      </article>

      <div className="mt-8">
        <CommentSection postId={post.id} isAdmin={isAdmin} currentUserId={currentUserId} />
      </div>
    </main>
  )
}
