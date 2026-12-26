import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { setRequestLocale } from 'next-intl/server'
import Image from 'next/image'
import { Link } from '@/i18n/navigation'
import VoteButtons from '@/components/VoteButtons'
import CommentSection from '@/components/CommentSection'
import MarkdownContent from '@/components/MarkdownContent'
import PostActionsClient from '@/components/PostActionsClient'
import { getYouTubeEmbedUrl, getYouTubeEmbedUrlFromThumbnail } from '@/lib/youtube'
import { ArrowLeft, Clock, Edit3, Bot } from 'lucide-react'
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
      users:user_id (name, username, avatar_url)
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
  const isAdmin = Boolean(profile?.data?.is_admin)
  const groupTags: Array<{ id: string; name: string; color: string }> = tags?.data ?? []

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
  const videoEmbedUrl =
    (post.video_url ? getYouTubeEmbedUrl(post.video_url) : null) ||
    (post.image_url ? getYouTubeEmbedUrlFromThumbnail(post.image_url) : null)

  return (
    <main className="min-h-screen bg-background">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-32 sm:pb-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground mb-6 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Volver al inicio</span>
        </Link>

        <article className="bg-card border border-border rounded-xl overflow-hidden relative shadow-sm">
          <div className="flex">
            {/* Votes: floating on mobile (left, to avoid the create button),
                lateral column from sm up. */}
            <div className="fixed bottom-6 left-6 z-50 bg-card border border-border rounded-xl shadow-2xl p-2 sm:static sm:z-auto sm:flex sm:items-start sm:bg-muted/30 sm:border-0 sm:rounded-none sm:shadow-none sm:p-4">
              <VoteButtons
                postId={post.id}
                initialVotes={post.vote_count}
                initialUserVote={vote?.data?.value ?? null}
              />
            </div>

            {/* Content section */}
            <div className="flex-1 min-w-0 p-4 sm:p-6">
              {videoEmbedUrl && (
                <div className="mb-6 overflow-hidden rounded-xl">
                  <iframe
                    src={videoEmbedUrl}
                    title={post.title}
                    loading="lazy"
                    className="w-full aspect-video rounded-xl"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              )}

              {post.image_url && !videoEmbedUrl && (
                <div className="relative mb-6">
                  <div
                    aria-hidden
                    className="absolute -inset-x-8 -inset-y-6 -z-10 overflow-hidden pointer-events-none rounded-[2rem]"
                    style={{
                      backgroundImage: `url(${post.image_url})`,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                      filter: 'blur(28px) saturate(1.1)',
                      transform: 'scale(1.08)',
                    }}
                  />
                  <div
                    aria-hidden
                    className="absolute -inset-x-8 -inset-y-6 -z-10 pointer-events-none rounded-[2rem] bg-gradient-to-b from-background/0 via-background/40 to-background"
                  />
                  <div className="overflow-hidden rounded-xl">
                    <Image
                      src={post.image_url}
                      alt={post.title}
                      width={900}
                      height={600}
                      className="w-full max-h-[600px] object-cover"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground mb-4">
                <div className="flex items-center gap-3">
                  <Link href={profileHref} className="inline-flex items-center gap-3 rounded-md hover:opacity-90 transition-opacity">
                    {displayAvatarUrl ? (
                      <Image
                        src={displayAvatarUrl}
                        alt=""
                        width={32}
                        height={32}
                        className="w-8 h-8 rounded-full object-cover"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white font-semibold text-sm">
                        {displayAvatarInitial}
                      </div>
                    )}
                    <p className="font-medium text-foreground">
                      {displayAuthor}
                    </p>
                  </Link>
                  <div>
                    {post.is_bot_post && (
                      <p className="inline-flex items-center gap-1 text-xs mt-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2 py-0.5">
                        <Bot className="h-3 w-3" />
                        bot
                      </p>
                    )}
                    <p className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {formatDate(post.created_at)}
                      {post.edited_at && (
                        <span className="flex items-center gap-1 ml-2 text-xs">
                          <Edit3 className="h-3 w-3" />
                          (editado)
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                
                {/* Post Actions */}
                <PostActionsClient 
                  postId={post.id}
                  userId={post.user_id}
                  currentUserId={currentUserId}
                  isAdmin={isAdmin}
                  createdAt={post.created_at}
                  isDeleted={post.is_deleted}
                  status={post.status as 'draft' | 'published'}
                />
              </div>

              {/* Tags sobre el título */}
              {post.tags && post.tags.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-3">
                  {post.tags.map((tagValue) => {
                    // Buscar el tag en los tags del grupo
                    const groupTag = groupTags.find(gt => 
                      gt.name.toLowerCase().replace(/\s+/g, '-') === tagValue
                    )
                    
                    return (
                      <span
                        key={tagValue}
                        className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium text-white"
                        style={{ backgroundColor: groupTag?.color || '#6b7280' }}
                      >
                        {groupTag?.name || tagValue}
                      </span>
                    )
                  })}
                </div>
              )}

              <h1 className="text-xl sm:text-3xl font-bold text-foreground mb-4">
                {post.title}
              </h1>
              
              {post.content && (
                <div className="mb-6">
                  <MarkdownContent content={post.content} />
                </div>
              )}
            </div>
          </div>
        </article>

        {/* Comments section */}
        <div className="mt-6">
          <CommentSection postId={post.id} isAdmin={isAdmin} currentUserId={currentUserId} />
        </div>
      </div>
    </main>
  )
}
