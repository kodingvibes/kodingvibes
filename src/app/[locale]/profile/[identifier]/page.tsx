import { createClient } from '@/lib/supabase/server'
import Image from 'next/image'
import { notFound } from 'next/navigation'
import { setRequestLocale } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import { escapeLikePattern } from '@/lib/profile'
import { UserAvatar } from '@/components/ui/Avatar'
import { plural, stripMarkdown, timeAgo } from '@/lib/format'

export const dynamic = 'force-dynamic'

interface PublicProfilePageProps {
  params: Promise<{
    locale: string
    identifier: string
  }>
}

type PublicProfile = {
  id: string
  username: string | null
  name: string | null
  avatar_url: string | null
  banner_url: string | null
  created_at: string
}

type RecentPost = {
  id: string
  title: string
  created_at: string
  vote_count: number
  groups: { name: string; slug: string } | null
}

type RecentComment = {
  id: string
  post_id: string
  content: string
  created_at: string
  posts: { id: string; title: string } | null
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const formatMemberSince = (dateString: string) => {
  return new Intl.DateTimeFormat('es-ES', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(dateString))
}

const getDisplayName = (profile: PublicProfile) => {
  if (profile.username) return `@${profile.username}`
  if (profile.name) return profile.name
  return 'usuario'
}

export default async function PublicProfilePage({ params }: PublicProfilePageProps) {
  const { locale, identifier } = await params
  setRequestLocale(locale)
  const cleanedIdentifier = (identifier || '').trim()

  if (!cleanedIdentifier) {
    notFound()
  }

  const supabase = await createClient()

  let profile: PublicProfile | null = null

  const { data: byUsername } = await supabase
    .from('users')
    .select('id, username, name, avatar_url, banner_url, created_at')
    .ilike('username', escapeLikePattern(cleanedIdentifier))
    .order('created_at', { ascending: true })
    .limit(10)

  if (byUsername && byUsername.length > 0) {
    // Pueden existir usernames antiguos que solo difieren en mayúsculas
    profile = byUsername.find((user) => user.username === cleanedIdentifier) ?? byUsername[0]
  } else if (UUID_REGEX.test(cleanedIdentifier)) {
    const { data: byId } = await supabase
      .from('users')
      .select('id, username, name, avatar_url, banner_url, created_at')
      .eq('id', cleanedIdentifier)
      .maybeSingle()

    profile = (byId as PublicProfile | null) || null
  }

  if (!profile) {
    notFound()
  }

  const [
    { count: postCount },
    { count: commentCount },
    { data: recentPostsData },
    { data: recentCommentsData },
    { data: authData },
  ] = await Promise.all([
    supabase
      .from('posts')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', profile.id)
      .eq('is_deleted', false)
      .eq('status', 'published'),
    supabase
      .from('comments')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', profile.id)
      .eq('is_deleted', false),
    supabase
      .from('posts')
      .select('id, title, created_at, vote_count, groups:group_id (name, slug)')
      .eq('user_id', profile.id)
      .eq('is_deleted', false)
      .eq('status', 'published')
      .order('created_at', { ascending: false })
      .limit(6),
    supabase
      .from('comments')
      .select('id, post_id, content, created_at, posts:post_id (id, title)')
      .eq('user_id', profile.id)
      .eq('is_deleted', false)
      .order('created_at', { ascending: false })
      .limit(6),
    supabase.auth.getUser(),
  ])

  const recentPosts = (recentPostsData || []) as RecentPost[]
  const recentComments = (recentCommentsData || []) as RecentComment[]
  const isOwnProfile = authData.user?.id === profile.id

  return (
    <main className="mx-auto max-w-4xl px-4 pb-32 pt-4 sm:px-6 sm:pb-16 sm:pt-8">
      <header>
        <div className="relative h-32 overflow-hidden rounded-2xl bg-primary/20 sm:h-44">
          {profile.banner_url && (
            <Image src={profile.banner_url} alt="" fill sizes="(min-width: 896px) 896px, 100vw" className="object-cover" priority />
          )}
        </div>
        <div className="px-1 sm:px-6">
          <div className="flex items-end justify-between gap-4">
            <div className="relative -mt-12 rounded-full bg-background p-1">
              <UserAvatar name={getDisplayName(profile)} src={profile.avatar_url} size={96} />
            </div>
            {isOwnProfile && (
              <Link href="/profile" className="btn btn-outline">
                Editar mi perfil
              </Link>
            )}
          </div>
          <h1 className="mt-3 break-words text-2xl font-bold sm:text-3xl">{getDisplayName(profile)}</h1>
          {profile.name && profile.username && <p className="text-muted-foreground">{profile.name}</p>}
          <p className="mt-2 text-sm text-muted-foreground">
            {plural(postCount || 0, 'post')} y {plural(commentCount || 0, 'comentario')} desde{' '}
            {formatMemberSince(profile.created_at)}
          </p>
        </div>
      </header>

      <div className="mt-10 grid gap-x-12 gap-y-10 sm:px-6 md:grid-cols-2">
        <section>
          <h2 className="text-xl font-semibold">Posts recientes</h2>
          {recentPosts.length === 0 ? (
            <p className="mt-3 text-muted-foreground">Todavía no ha publicado posts.</p>
          ) : (
            <ul className="mt-2">
              {recentPosts.map((post) => (
                <li key={post.id} className="border-b border-border">
                  <Link href={`/post/${post.id}`} className="group block py-3">
                    <p className="line-clamp-2 font-semibold transition-colors group-hover:text-primary group-active:text-primary">{post.title}</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {plural(post.vote_count ?? 0, 'voto')}, {timeAgo(post.created_at)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2 className="text-xl font-semibold">Comentarios recientes</h2>
          {recentComments.length === 0 ? (
            <p className="mt-3 text-muted-foreground">Todavía no ha comentado.</p>
          ) : (
            <ul className="mt-2">
              {recentComments.map((comment) => (
                <li key={comment.id} className="border-b border-border">
                  <Link href={`/post/${comment.post_id}?comment=${comment.id}`} className="group block py-3">
                    <p className="line-clamp-2 transition-colors group-hover:text-primary group-active:text-primary">{stripMarkdown(comment.content || '')}</p>
                    <p className="mt-1 line-clamp-1 text-sm text-muted-foreground">
                      {comment.posts?.title ? `En «${comment.posts.title}», ` : ''}
                      {timeAgo(comment.created_at)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  )
}
