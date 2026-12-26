'use client'

import { createClient } from '@/lib/supabase/client'
import { getDbErrorMessage } from '@/lib/db-errors'
import { useParams } from 'next/navigation'
import { Link, useRouter } from '@/i18n/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Lock, Plus, Settings, Search, ChevronLeft, ChevronRight } from 'lucide-react'
import PostCard from '@/components/PostCard'
import EventCard from '@/components/EventCard'
import EventForm from '@/components/EventForm'
import { FadeImage } from '@/components/motion/FadeImage'
import { ListMotion } from '@/components/motion/ListMotion'
import { Pending } from '@/components/motion/Pending'
import { Presence } from '@/components/motion/Presence'
import { SlidingIndicator } from '@/components/motion/SlidingIndicator'
import { SwapMotion } from '@/components/motion/SwapMotion'
import SortTabs from '@/components/SortTabs'
import { ChannelIcon, UserAvatar } from '@/components/ui/Avatar'
import { channelColor } from '@/lib/channel-color'
import { confirmAction, requireAuth, toast } from '@/lib/feedback'
import { plural } from '@/lib/format'
import type { Tables } from '@/types/database'
import type { User } from '@supabase/supabase-js'
import { getEventStatus } from '@/lib/events'
import { escapeLikePattern, getPublicProfileHref } from '@/lib/profile'

type Group = Tables<'groups'>
type Post = Tables<'posts'> & {
  users: { name: string | null; username: string | null; avatar_url: string | null } | null
  comments: { count: number }[]
}
type GroupMember = {
  id: string
  role: string
  joined_at: string
  user_id: string
  users: { username: string | null } | null
}

type Event = Tables<'events'>

interface PostWithCount extends Post {
  comments_count: number
}

interface EventWithAttendees extends Event {
  users?: { name: string | null; username: string | null } | null
  attendee_count?: number
}

type GroupTagRow = {
  group_id: string
  name: string
  color: string
}

const POSTS_PER_PAGE = 50
const MEMBERS_PER_PAGE = 12

const normalizeTagValue = (value: string) => value.toLowerCase().trim().replace(/\s+/g, '-')

export default function GroupPage() {
  const router = useRouter()
  const params = useParams()
  const slug = params.slug as string
  
  const [group, setGroup] = useState<Group | null>(null)
  const [posts, setPosts] = useState<PostWithCount[]>([])
  const [hasMorePosts, setHasMorePosts] = useState(false)
  const [loadingPosts, setLoadingPosts] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  // El orden de los posts que ya se ven; `sortBy` es el que se pidió.
  const [shownSort, setShownSort] = useState<'popular' | 'recent'>('recent')
  const [changingMembership, setChangingMembership] = useState(false)
  const postsRequestRef = useRef(0)
  const [members, setMembers] = useState<GroupMember[]>([])
  const [memberTotal, setMemberTotal] = useState(0)
  const [loadingMembers, setLoadingMembers] = useState(true)
  const [loading, setLoading] = useState(true)
  const [user, setUser] = useState<User | null>(null)
  const [loadedVotes, setLoadedVotes] = useState<{
    posts: PostWithCount[]
    values: Record<string, number>
  } | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [isMember, setIsMember] = useState(false)
  const [userRole, setUserRole] = useState<string | null>(null)
  const [sortBy, setSortBy] = useState<'popular' | 'recent'>('recent')
  const [activeTab, setActiveTab] = useState<'posts' | 'members' | 'events'>('posts')
  const [memberSearch, setMemberSearch] = useState('')
  const [memberPage, setMemberPage] = useState(1)
  const [events, setEvents] = useState<EventWithAttendees[]>([])
  const [showEventForm, setShowEventForm] = useState(false)
  const [eventFilter, setEventFilter] = useState<'upcoming' | 'past' | 'all'>('upcoming')
  const [tagStylesByKey, setTagStylesByKey] = useState<Record<string, { name: string; color: string }>>({})
  const supabase = useMemo(() => createClient(), [])

  // One query for the votes of all loaded posts instead of one per card.
  useEffect(() => {
    let cancelled = false

    const loadVotes = async () => {
      const values: Record<string, number> = {}

      if (user && posts.length > 0) {
        const { data, error } = await supabase
          .from('votes')
          .select('post_id, value')
          .eq('user_id', user.id)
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
  }, [user, posts, supabase])

  const fetchPosts = useCallback(async (groupId: string, sort: 'popular' | 'recent', from = 0) => {
    let query = supabase
      .from('posts')
      .select(`
        *,
        users:user_id (name, username, avatar_url),
        comments:comments (count)
      `)
      .eq('group_id', groupId)
      .eq('is_deleted', false)
      .eq('status', 'published')
      .eq('comments.is_deleted', false)
      .gte('vote_count', 0)

    if (sort === 'popular') {
      query = query.order('vote_count', { ascending: false })
    }

    const { data, error } = await query
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, from + POSTS_PER_PAGE - 1)

    if (error) {
      console.error('Error fetching posts:', error)
      return null
    }

    return (data || []).map(post => ({
      ...post,
      comments_count: post.comments?.[0]?.count || 0
    }))
  }, [supabase])

  const fetchEvents = useCallback(async (groupId: string) => {
    const { data: eventsData } = await supabase
      .from('events')
      .select(`
        *,
        users:created_by (name, username),
        attendees:event_attendees (count)
      `)
      .eq('group_id', groupId)
      .order('start_date', { ascending: true })

    return (eventsData || []).map(event => ({
      ...event,
      attendee_count: event.attendees?.[0]?.count || 0
    }))
  }, [supabase])

  useEffect(() => {
    let cancelled = false
    // Invalida cualquier carga de posts pendiente del canal anterior
    postsRequestRef.current++

    const fetchGroupData = async () => {
      const [{ data: { user: currentUser } }, { data: groupData }] = await Promise.all([
        supabase.auth.getUser(),
        supabase
          .from('groups')
          .select('*')
          .eq('slug', slug)
          .eq('is_active', true)
          .maybeSingle(),
      ])
      if (cancelled) return

      if (!groupData) {
        router.push('/channels')
        return
      }

      const [userData, membership, { data: tagRows }] = await Promise.all([
        currentUser
          ? supabase
              .from('users')
              .select('is_admin')
              .eq('id', currentUser.id)
              .maybeSingle()
              .then(({ data }) => data)
          : null,
        currentUser
          ? supabase
              .from('group_members')
              .select('role')
              .eq('group_id', groupData.id)
              .eq('user_id', currentUser.id)
              .maybeSingle()
              .then(({ data }) => data)
          : null,
        supabase
          .from('group_tags')
          .select('group_id, name, color')
          .eq('group_id', groupData.id),
      ])
      if (cancelled) return

      const userIsAdmin = Boolean(userData?.is_admin)
      const canView =
        groupData.is_public ||
        Boolean(membership) ||
        userIsAdmin ||
        (currentUser !== null && groupData.created_by === currentUser.id)

      const [loadedPosts, initialEvents] = canView
        ? await Promise.all([fetchPosts(groupData.id, 'recent'), fetchEvents(groupData.id)])
        : [[], []]
      if (cancelled) return
      const initialPosts = loadedPosts ?? []
      if (!loadedPosts) toast.error('No se pudieron cargar los posts')

      const nextTagStyles: Record<string, { name: string; color: string }> = {}
      for (const tag of (tagRows || []) as GroupTagRow[]) {
        nextTagStyles[`${tag.group_id}:${normalizeTagValue(tag.name)}`] = { name: tag.name, color: tag.color }
      }

      setUser(currentUser)
      setGroup(groupData)
      setIsAdmin(userIsAdmin)
      setIsMember(Boolean(membership))
      setUserRole(membership?.role ?? null)
      setTagStylesByKey(nextTagStyles)
      setSortBy('recent')
      setShownSort('recent')
      setPosts(initialPosts)
      setHasMorePosts(initialPosts.length === POSTS_PER_PAGE)
      setLoadingPosts(false)
      setLoadingMore(false)
      setMemberSearch('')
      setMemberPage(1)
      setEvents(initialEvents)
      setLoading(false)
    }

    fetchGroupData()
    return () => {
      cancelled = true
    }
  }, [slug, router, supabase, fetchPosts, fetchEvents])

  const groupId = group?.id
  const userId = user?.id

  // Los miembros solo se cargan al abrir su pestaña y de página en página: el
  // canal por defecto incluye a todos los usuarios del sitio.
  useEffect(() => {
    if (activeTab !== 'members' || !groupId || !userId) return

    let cancelled = false
    const search = memberSearch.trim()

    const fetchMembers = async () => {
      setLoadingMembers(true)
      const from = (memberPage - 1) * MEMBERS_PER_PAGE

      let query = supabase
        .from('group_members')
        .select('id, role, joined_at, user_id, users!inner(username)', { count: 'exact' })
        .eq('group_id', groupId)

      if (search) {
        query = query.ilike('users.username', `%${escapeLikePattern(search)}%`)
      }

      const { data, count, error } = await query
        .order('joined_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, from + MEMBERS_PER_PAGE - 1)
      if (cancelled) return

      if (error) {
        console.error('Error fetching members:', error)
      }

      setMembers(data || [])
      setMemberTotal(count || 0)
      setLoadingMembers(false)
    }

    const timer = setTimeout(fetchMembers, search ? 300 : 0)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [activeTab, groupId, userId, isMember, memberSearch, memberPage, supabase])

  const handleSortChange = async (nextSort: 'popular' | 'recent') => {
    if (!group || nextSort === sortBy) return

    setSortBy(nextSort)
    const requestId = ++postsRequestRef.current
    setLoadingPosts(true)
    const nextPosts = await fetchPosts(group.id, nextSort)
    // Descarta la respuesta si mientras tanto se pidió otro orden
    if (requestId !== postsRequestRef.current) return

    setLoadingPosts(false)
    setLoadingMore(false)
    if (!nextPosts) {
      setSortBy(shownSort)
      toast.error('No se pudieron cargar los posts')
      return
    }
    setShownSort(nextSort)
    setPosts(nextPosts)
    setHasMorePosts(nextPosts.length === POSTS_PER_PAGE)
  }

  const handleLoadMorePosts = async () => {
    if (!group) return

    const requestId = ++postsRequestRef.current
    setLoadingMore(true)
    const nextPosts = await fetchPosts(group.id, sortBy, posts.length)
    if (requestId !== postsRequestRef.current) return

    setLoadingMore(false)
    if (!nextPosts) {
      toast.error('No se pudieron cargar más posts')
      return
    }

    // Un post nuevo desplaza las páginas y puede repetir el último ya cargado
    setPosts(prev => {
      const loadedIds = new Set(prev.map(post => post.id))
      return [...prev, ...nextPosts.filter(post => !loadedIds.has(post.id))]
    })
    setHasMorePosts(nextPosts.length === POSTS_PER_PAGE)
  }

  const handleJoinGroup = async () => {
    if (!user) {
      // El Header abre el modal de acceso sin salir de la página
      requireAuth()
      return
    }

    if (!group) return

    setChangingMembership(true)
    const { error } = await supabase
      .from('group_members')
      .insert({ group_id: group.id, user_id: user.id })
    setChangingMembership(false)

    if (error) {
      console.error('Error joining channel:', error)
      toast.error(getDbErrorMessage(error, 'Error al unirse al canal'))
      return
    }

    setIsMember(true)
    setUserRole('member')
    toast.success(`Te uniste a ${group.name}`)
  }

  const handleLeaveGroup = async () => {
    if (!user || !group) return
    // A un canal privado no se puede volver sin que alguien te agregue
    if (!group.is_public && !(await confirmAction(`¿Salir de ${group.name}? Para volver tendrán que agregarte.`, 'Salir'))) return

    setChangingMembership(true)
    const { error } = await supabase
      .from('group_members')
      .delete()
      .eq('group_id', group.id)
      .eq('user_id', user.id)
    setChangingMembership(false)

    if (error) {
      console.error('Error leaving channel:', error)
      toast.error(getDbErrorMessage(error, 'Error al salir del canal'))
      return
    }

    setIsMember(false)
    setUserRole(null)
    if (!group.is_public && !isAdmin) {
      setPosts([])
      setHasMorePosts(false)
      setEvents([])
    }
  }

  const refreshEvents = async () => {
    if (!group) return
    setEvents(await fetchEvents(group.id))
  }

  if (loading) {
    return (
      // Mismas medidas que la página, para que al llegar nada cambie de sitio.
      <main className="mx-auto max-w-4xl px-4 pb-32 pt-4 sm:px-6 sm:pb-16 sm:pt-8" aria-busy="true">
        <div className="skeleton h-36 rounded-2xl sm:h-48" />
        <div className="px-1 sm:px-6">
          <div className="skeleton relative -mt-11 h-[88px] w-[88px] rounded-[25px] ring-4 ring-background" />
          <div className="skeleton mt-4 h-8 w-56" />
          <div className="skeleton mt-3 h-5 w-80 max-w-full" />
          <div className="skeleton mt-3 h-4 w-36" />
        </div>
        <div className="mt-6 h-[46px] border-b border-border" />
        <div className="pt-6 sm:px-6">
          <div className="skeleton h-11 w-[232px]" />
          <div className="mt-6 space-y-6">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton h-32" />
            ))}
          </div>
        </div>
      </main>
    )
  }

  if (!group) {
    return (
      <main className="min-h-screen bg-background">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center">
          <h1 className="text-2xl font-bold text-foreground mb-4">Canal no encontrado</h1>
          <Link href="/channels" className="text-primary hover:underline">
            Ver todos los canales
          </Link>
        </div>
      </main>
    )
  }

  const isGroupCreator = Boolean(user) && group.created_by === user?.id
  const canViewContent = group.is_public || isMember || isGroupCreator || isAdmin
  const canManageGroup = isGroupCreator || isAdmin || userRole === 'admin' || userRole === 'moderator'
  // A los canales privados solo se entra si un administrador te agrega
  const canJoin = !isMember && !group.is_default && (group.is_public || isGroupCreator)

  const tabs = [
    { id: 'posts' as const, label: 'Posts' },
    ...(user ? [{ id: 'members' as const, label: 'Miembros' }] : []),
    { id: 'events' as const, label: 'Eventos' },
  ]
  const memberPages = Math.ceil(memberTotal / MEMBERS_PER_PAGE)

  const filteredEvents = events.filter((event) => {
    if (eventFilter === 'all') return true
    const status = getEventStatus(event)
    const isPast = status === 'completed' || status === 'cancelled'
    return eventFilter === 'past' ? isPast : !isPast
  })
  // Llegan en orden ascendente; de los pasados interesa el más reciente
  if (eventFilter === 'past') filteredEvents.reverse()

  const privateNotice = (
    <div className="py-16">
      <Lock className="h-6 w-6 text-muted-foreground" aria-hidden />
      <h2 className="mt-3 text-lg font-semibold">Este canal es privado</h2>
      <p className="mt-1 text-muted-foreground">Para entrar, pide a quien lo administra que te agregue.</p>
    </div>
  )

  return (
    <main className="fade-in mx-auto max-w-4xl px-4 pb-32 pt-4 sm:px-6 sm:pb-16 sm:pt-8">
      <header>
        <div
          className="relative h-36 overflow-hidden rounded-2xl sm:h-48"
          style={{ backgroundColor: channelColor(group) }}
        >
          {group.banner_url && (
            <FadeImage src={group.banner_url} alt="" fill sizes="(min-width: 896px) 896px, 100vw" className="object-cover" priority />
          )}
        </div>

        <div className="px-1 sm:px-6">
          <div className="flex items-end justify-between gap-4">
            <ChannelIcon channel={group} size={88} className="relative -mt-11 ring-4 ring-background" />
            <div className="flex flex-wrap justify-end gap-2 pt-3">
              {canManageGroup && (
                <Link href={`/channel/${slug}/admin`} className="btn btn-outline">
                  <Settings className="h-4 w-4" />
                  Administrar
                </Link>
              )}
              {((isMember && !group.is_default && !isGroupCreator) || canJoin) && (
                <button
                  onClick={isMember ? handleLeaveGroup : handleJoinGroup}
                  disabled={changingMembership}
                  className={`btn ${isMember ? 'btn-outline' : 'btn-primary'}`}
                >
                  <Pending on={changingMembership}>
                    <SwapMotion as="span" id={isMember ? 'salir' : 'unirse'} className="inline-block">
                      {isMember ? 'Salir' : 'Unirse'}
                    </SwapMotion>
                  </Pending>
                </button>
              )}
            </div>
          </div>

          <h1 className="font-display mt-4 flex flex-wrap items-center gap-2 text-2xl font-semibold sm:text-3xl">
            {group.name}
            {!group.is_public && <Lock className="h-5 w-5 text-muted-foreground" aria-label="Canal privado" />}
          </h1>
          {group.description && <p className="mt-2 max-w-[68ch]">{group.description}</p>}
          <p className="mt-2 text-sm text-muted-foreground">
            {plural(group.member_count ?? 0, 'miembro')}, {plural(group.post_count ?? 0, 'post')}
          </p>
        </div>
      </header>

      <div role="tablist" aria-label="Secciones del canal" className="relative mt-6 flex gap-6 border-b border-border sm:px-6">
        <SlidingIndicator className="border-b-2 border-primary" />
        {tabs.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`-mb-px border-b-2 py-3 text-sm font-semibold transition-[color,opacity] active:opacity-70 ${
              activeTab === tab.id
                ? 'indicated border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <SwapMotion id={activeTab} className="min-h-[60vh] pt-6 sm:px-6">
        {activeTab === 'posts' && (!canViewContent ? privateNotice : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SortTabs sort={sortBy} onChange={handleSortChange} />
              <Presence>
                {isMember && (
                  <Link href={`/submit?channel=${group.id}`} className="fade-in btn btn-primary">
                    <Plus className="h-4 w-4" />
                    Publicar aquí
                  </Link>
                )}
              </Presence>
            </div>

            {posts.length > 0 ? (
              <div className={`transition-opacity duration-200 ${loadingPosts ? 'opacity-50' : ''}`}>
                <SwapMotion id={shownSort}>
                {posts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    showChannel={false}
                    currentUserId={user?.id ?? null}
                    isAdmin={isAdmin}
                    tagStylesByKey={tagStylesByKey}
                    initialUserVote={loadedVotes?.values[post.id] ?? null}
                    votesReady={loadedVotes?.posts === posts}
                  />
                ))}
                </SwapMotion>
                {hasMorePosts && (
                  <button onClick={handleLoadMorePosts} disabled={loadingPosts || loadingMore} className="btn btn-outline mt-6">
                    <Pending on={loadingMore}>Cargar más posts</Pending>
                  </button>
                )}
              </div>
            ) : (
              <div className="py-16">
                <h2 className="text-lg font-semibold">Este canal todavía no tiene posts</h2>
                {isMember ? (
                  <Link href={`/submit?channel=${group.id}`} className="btn btn-primary mt-4">
                    Publicar el primero
                  </Link>
                ) : canJoin && (
                  <p className="mt-1 text-muted-foreground">Únete para publicar el primero.</p>
                )}
              </div>
            )}
          </>
        ))}

        {activeTab === 'members' && user && (
          <div>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <input
                type="search"
                aria-label="Buscar miembros"
                placeholder="Buscar por nombre de usuario"
                value={memberSearch}
                onChange={(e) => {
                  setLoadingMembers(true)
                  setMemberSearch(e.target.value)
                  setMemberPage(1)
                }}
                className="field pl-10 pr-4"
              />
            </div>

            {members.length > 0 ? (
              <ListMotion
                as="ul"
                className={`mt-4 grid content-start gap-x-8 transition-opacity duration-200 sm:grid-cols-2 ${loadingMembers ? 'opacity-50' : ''} ${
                  // Con varias páginas, la última no encoge la lista ni mueve los botones.
                  memberPages > 1 ? 'min-h-[732px] sm:min-h-[366px]' : ''
                }`}
              >
                {members.map((member) => (
                  <li key={member.id} className="border-b border-border">
                    <Link
                      href={getPublicProfileHref(member.users?.username, member.user_id)}
                      className="group flex items-center gap-3 py-3"
                    >
                      <UserAvatar name={member.users?.username || '?'} size={36} />
                      <span className="min-w-0 truncate font-semibold group-hover:underline">
                        @{member.users?.username || 'usuario'}
                      </span>
                      {(member.role === 'admin' || member.role === 'moderator') && (
                        <span className="ml-auto text-sm text-muted-foreground">
                          {member.role === 'admin' ? 'Administra' : 'Modera'}
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ListMotion>
            ) : loadingMembers ? (
              <div role="status" className="mt-4 grid gap-x-8 sm:grid-cols-2">
                <span className="sr-only">Cargando miembros</span>
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <div key={i} aria-hidden className="flex items-center gap-3 border-b border-border py-3">
                    <span className="skeleton h-9 w-9 rounded-full" />
                    <span className="skeleton h-4 w-32" />
                  </div>
                ))}
              </div>
            ) : (
              <p className="fade-in py-12 text-muted-foreground">
                {memberSearch
                  ? `Nadie en este canal coincide con «${memberSearch}».`
                  : 'Este canal todavía no tiene miembros.'}
              </p>
            )}

            {memberPages > 1 && (
              <nav aria-label="Páginas de miembros" className="mt-6 flex items-center justify-center gap-3">
                <button
                  onClick={() => setMemberPage((page) => Math.max(1, page - 1))}
                  disabled={memberPage === 1}
                  aria-label="Página anterior"
                  className="btn btn-outline px-2.5"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="text-sm text-muted-foreground">
                  Página {memberPage} de {memberPages}
                </span>
                <button
                  onClick={() => setMemberPage((page) => Math.min(memberPages, page + 1))}
                  disabled={memberPage === memberPages}
                  aria-label="Página siguiente"
                  className="btn btn-outline px-2.5"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </nav>
            )}
          </div>
        )}

        {activeTab === 'events' && (!canViewContent ? privateNotice : (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <select
                aria-label="Qué eventos mostrar"
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value as typeof eventFilter)}
                className="rounded-lg border border-input bg-card px-3 py-2 text-sm font-semibold"
              >
                <option value="upcoming">Próximos</option>
                <option value="past">Pasados</option>
                <option value="all">Todos</option>
              </select>
              <Presence>
                {isMember && (
                  <button onClick={() => setShowEventForm(true)} className="fade-in btn btn-primary">
                    <Plus className="h-4 w-4" />
                    Crear evento
                  </button>
                )}
              </Presence>
            </div>

            <SwapMotion id={eventFilter}>
            {filteredEvents.length > 0 ? (
              <ListMotion key={eventFilter} grow className="mt-2">
                {filteredEvents.map((event) => (
                  <EventCard key={event.id} event={event} />
                ))}
              </ListMotion>
            ) : (
              <p className="py-12 text-muted-foreground">
                {eventFilter === 'upcoming'
                  ? 'No hay eventos próximos.'
                  : eventFilter === 'past'
                    ? 'No hay eventos pasados.'
                    : 'Este canal todavía no tiene eventos.'}
              </p>
            )}
            </SwapMotion>
          </div>
        ))}

        <Presence>{showEventForm && user && (
          <EventForm
            groupId={group.id}
            groupSlug={slug}
            userId={user.id}
            onClose={() => setShowEventForm(false)}
            onSuccess={refreshEvents}
          />
        )}</Presence>
      </SwapMotion>
    </main>
  )
}
