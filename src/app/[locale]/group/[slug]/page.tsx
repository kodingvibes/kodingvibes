'use client'

import { createClient } from '@/lib/supabase/client'
import { getDbErrorMessage } from '@/lib/db-errors'
import { useParams } from 'next/navigation'
import { Link, useRouter } from '@/i18n/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { 
  Users, Lock, Globe, Plus, ArrowLeft, Hash,
  TrendingUp, Clock, Settings, UserPlus, LogOut,
  Shield, Crown, Home, Search, ChevronLeft, ChevronRight,
  Calendar
} from 'lucide-react'
import PostCard from '@/components/PostCard'
import EventCard from '@/components/EventCard'
import EventForm from '@/components/EventForm'
import Image from 'next/image'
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

      const [initialPosts, initialEvents] = canView
        ? await Promise.all([fetchPosts(groupData.id, 'recent'), fetchEvents(groupData.id)])
        : [[], []]
      if (cancelled) return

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
      setPosts(initialPosts)
      setHasMorePosts(initialPosts.length === POSTS_PER_PAGE)
      setLoadingPosts(false)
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

    setPosts(nextPosts)
    setHasMorePosts(nextPosts.length === POSTS_PER_PAGE)
    setLoadingPosts(false)
  }

  const handleLoadMorePosts = async () => {
    if (!group) return

    const requestId = ++postsRequestRef.current
    setLoadingPosts(true)
    const nextPosts = await fetchPosts(group.id, sortBy, posts.length)
    if (requestId !== postsRequestRef.current) return

    // Un post nuevo desplaza las páginas y puede repetir el último ya cargado
    setPosts(prev => {
      const loadedIds = new Set(prev.map(post => post.id))
      return [...prev, ...nextPosts.filter(post => !loadedIds.has(post.id))]
    })
    setHasMorePosts(nextPosts.length === POSTS_PER_PAGE)
    setLoadingPosts(false)
  }

  const handleJoinGroup = async () => {
    if (!user) {
      // El Header abre el modal de acceso sin salir de la página
      window.dispatchEvent(new Event('kv:auth-required'))
      return
    }

    if (!group) return

    const { error } = await supabase
      .from('group_members')
      .insert({ group_id: group.id, user_id: user.id })

    if (error) {
      console.error('Error joining channel:', error)
      alert(getDbErrorMessage(error, 'Error al unirse al canal'))
      return
    }

    setIsMember(true)
    setUserRole('member')
  }

  const handleLeaveGroup = async () => {
    if (!user || !group) return

    const { error } = await supabase
      .from('group_members')
      .delete()
      .eq('group_id', group.id)
      .eq('user_id', user.id)

    if (error) {
      console.error('Error leaving channel:', error)
      alert(getDbErrorMessage(error, 'Error al salir del canal'))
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
      <main className="min-h-screen bg-background">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="h-48 bg-muted rounded-xl animate-pulse mb-6" />
          <div className="space-y-4">
            {[1, 2, 3].map(i => (
              <div key={i} className="h-32 bg-muted rounded-xl animate-pulse" />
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

  return (
    <main className="min-h-screen bg-background">
      {/* Group Header */}
      <div className="relative text-white overflow-hidden">
        {/* Banner Background */}
        {group.banner_url ? (
          <div className="absolute inset-0">
            <Image
              src={group.banner_url}
              alt="Banner del grupo"
              fill
              className="object-cover"
              priority
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent" />
          </div>
        ) : (
          <div 
            className="absolute inset-0"
            style={{ backgroundColor: group.color || '#6366f1' }}
          />
        )}
        
        <div className="relative max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <Link 
            href="/channels" 
            className="inline-flex items-center gap-2 text-white/80 hover:text-white mb-4"
          >
            <ArrowLeft className="h-4 w-4" />
            Volver a canales
          </Link>
          
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
            <div className="flex items-center gap-4">
              {/* Group Icon */}
              {group.icon_url ? (
                <div className="w-20 h-20 rounded-2xl overflow-hidden flex-shrink-0 ring-4 ring-white/30">
                  <Image
                    src={group.icon_url}
                    alt={group.name}
                    width={80}
                    height={80}
                    className="object-cover w-full h-full"
                  />
                </div>
              ) : (
                <div 
                  className="w-20 h-20 bg-white/20 rounded-2xl flex items-center justify-center text-4xl font-bold flex-shrink-0"
                >
                  {group.name.charAt(0).toUpperCase()}
                </div>
              )}
              <div>
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <h1 className="text-3xl font-bold">{group.name}</h1>
                  {group.is_default && (
                    <span className="inline-flex items-center gap-1 bg-yellow-400/30 text-yellow-100 px-2 py-1 rounded-full text-xs font-medium">
                      <Home className="h-3 w-3" />
                      Canal Principal
                    </span>
                  )}
                  {group.is_public ? (
                    <span className="inline-flex items-center gap-1 bg-white/20 px-2 py-1 rounded-full text-xs font-medium">
                      <Globe className="h-3 w-3" />
                      Público
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 bg-white/20 px-2 py-1 rounded-full text-xs font-medium">
                      <Lock className="h-3 w-3" />
                      Privado
                    </span>
                  )}
                </div>
                <p className="text-white/80 text-sm mb-2">/{group.slug}</p>
                <div className="flex items-center gap-4 text-sm text-white/90">
                  <span className="flex items-center gap-1">
                    <Users className="h-4 w-4" />
                    {group.member_count} miembros
                  </span>
                  <span>•</span>
                  <span>{group.post_count} posts</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {canManageGroup && (
                <Link
                  href={`/channel/${slug}/admin`}
                  className="inline-flex items-center gap-2 bg-white/20 hover:bg-white/30 text-white px-4 py-2 rounded-full font-medium transition-colors"
                >
                  <Settings className="h-4 w-4" />
                  Administrar
                </Link>
              )}
              {isMember && !group.is_default && !isGroupCreator && (
                <button
                  onClick={handleLeaveGroup}
                  className="inline-flex items-center gap-2 bg-white/20 hover:bg-white/30 text-white px-4 py-2 rounded-full font-medium transition-colors"
                >
                  <LogOut className="h-4 w-4" />
                  Salir
                </button>
              )}
              {canJoin && (
                <button
                  onClick={handleJoinGroup}
                  className="inline-flex items-center gap-2 bg-white text-indigo-600 px-6 py-2 rounded-full font-semibold hover:bg-white/90 transition-colors"
                >
                  <UserPlus className="h-5 w-5" />
                  Unirse
                </button>
              )}
            </div>
          </div>

          {group.description && (
            <p className="mt-4 text-white/90 max-w-3xl">{group.description}</p>
          )}
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-32 sm:pb-8">
        {/* Tabs */}
        <div className="flex items-center gap-2 mb-6 border-b border-border">
          <button
            onClick={() => setActiveTab('posts')}
            className={`flex items-center gap-2 px-4 py-3 font-medium text-sm border-b-2 transition-colors ${
              activeTab === 'posts'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Hash className="h-4 w-4" />
            Posts
          </button>
          {user && (
            <button
              onClick={() => setActiveTab('members')}
              className={`flex items-center gap-2 px-4 py-3 font-medium text-sm border-b-2 transition-colors ${
                activeTab === 'members'
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <Users className="h-4 w-4" />
              Miembros ({group.member_count})
            </button>
          )}
          <button
            onClick={() => setActiveTab('events')}
            className={`flex items-center gap-2 px-4 py-3 font-medium text-sm border-b-2 transition-colors ${
              activeTab === 'events'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Calendar className="h-4 w-4" />
            Eventos ({group.event_count || 0})
          </button>
        </div>

        {activeTab === 'posts' && (
          <>
            {/* Sort tabs */}
            <div className="flex items-center justify-between gap-2 mb-6">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleSortChange('popular')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-full font-medium text-sm transition-colors ${
                    sortBy === 'popular'
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground hover:bg-muted/80'
                  }`}
                >
                  <TrendingUp className="h-4 w-4" />
                  <span>Populares</span>
                </button>
                <button
                  onClick={() => handleSortChange('recent')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-full font-medium text-sm transition-colors ${
                    sortBy === 'recent'
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground hover:bg-muted/80'
                  }`}
                >
                  <Clock className="h-4 w-4" />
                  <span>Recientes</span>
                </button>
              </div>

              {isMember && (
                <Link
                  href={`/submit?channel=${group.id}`}
                  className="inline-flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2 rounded-full font-medium hover:opacity-90 transition-opacity text-sm"
                >
                  <Plus className="h-4 w-4" />
                  Nuevo post
                </Link>
              )}
            </div>

            {/* Posts feed */}
            {!canViewContent ? (
              <div className="text-center py-16 bg-card rounded-xl border border-border border-dashed">
                <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center mx-auto mb-4">
                  <Lock className="h-8 w-8 text-muted-foreground" />
                </div>
                <h3 className="text-lg font-semibold text-foreground mb-2">
                  Canal privado
                </h3>
                <p className="text-muted-foreground">
                  Solo entran las personas que agregue un administrador del canal
                </p>
              </div>
            ) : posts.length > 0 ? (
              <div className="space-y-4">
                {posts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    currentUserId={user?.id ?? null}
                    isAdmin={isAdmin}
                    tagStylesByKey={tagStylesByKey}
                    initialUserVote={loadedVotes?.values[post.id] ?? null}
                    votesReady={loadedVotes?.posts === posts}
                  />
                ))}
                {hasMorePosts && (
                  <button
                    onClick={handleLoadMorePosts}
                    disabled={loadingPosts}
                    className="block mx-auto px-6 py-2 border border-border rounded-full text-sm font-medium hover:bg-muted disabled:opacity-50 transition-colors"
                  >
                    {loadingPosts ? 'Cargando...' : 'Cargar más'}
                  </button>
                )}
              </div>
            ) : (
              <div className="text-center py-16 bg-card rounded-xl border border-border border-dashed">
                <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center mx-auto mb-4">
                  <Hash className="h-8 w-8 text-muted-foreground" />
                </div>
                <p className="text-muted-foreground text-lg mb-4">No hay posts aún</p>
                {isMember && (
                  <Link
                    href={`/submit?channel=${group.id}`}
                    className="inline-flex items-center gap-2 text-primary hover:underline font-medium"
                  >
                    <Plus className="h-4 w-4" />
                    Sé el primero en publicar
                  </Link>
                )}
              </div>
            )}
          </>
        )}

        {activeTab === 'members' && user && (
          <div>
            {/* Búsqueda de miembros */}
            <div className="mb-6">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Buscar por username..."
                  value={memberSearch}
                  onChange={(e) => {
                    setMemberSearch(e.target.value)
                    setMemberPage(1) // Reset a página 1 al buscar
                  }}
                  className="w-full pl-10 pr-4 py-2 bg-muted border border-border rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                />
              </div>
            </div>

            {/* Lista de miembros paginada */}
            {(() => {
              const totalPages = Math.ceil(memberTotal / MEMBERS_PER_PAGE)

              return (
                <>
                  {members.length > 0 ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                      {members.map((member) => (
                        <div 
                          key={member.id} 
                          className="bg-card border border-border rounded-lg p-3 flex flex-col items-center gap-2 hover:border-primary/50 transition-colors"
                        >
                          <Link
                            href={getPublicProfileHref(member.users?.username, member.user_id)}
                            className="w-10 h-10 bg-muted rounded-full flex items-center justify-center hover:opacity-90 transition-opacity"
                          >
                            <span className="text-sm font-medium text-muted-foreground">
                              {member.users?.username?.charAt(0).toUpperCase() || '?'}
                            </span>
                          </Link>
                          <div className="text-center min-w-0 w-full">
                            <Link
                              href={getPublicProfileHref(member.users?.username, member.user_id)}
                              className="font-medium text-foreground text-sm truncate inline-block hover:text-primary transition-colors"
                            >
                              @{member.users?.username || 'usuario'}
                            </Link>
                            {member.role === 'admin' && (
                              <span className="inline-flex items-center gap-1 text-xs text-orange-500">
                                <Crown className="h-3 w-3" />
                                Admin
                              </span>
                            )}
                            {member.role === 'moderator' && (
                              <span className="inline-flex items-center gap-1 text-xs text-blue-500">
                                <Shield className="h-3 w-3" />
                                Mod
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-12 bg-card rounded-xl border border-border border-dashed">
                      <Users className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
                      <p className="text-muted-foreground">
                        {loadingMembers ? 'Cargando...' : memberSearch ? 'No se encontraron miembros' : 'No hay miembros aún'}
                      </p>
                    </div>
                  )}

                  {/* Paginación */}
                  {totalPages > 1 && (
                    <div className="flex items-center justify-center gap-2 mt-6">
                      <button
                        onClick={() => setMemberPage(p => Math.max(1, p - 1))}
                        disabled={memberPage === 1}
                        className="p-2 rounded-lg bg-muted hover:bg-muted/80 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <div className="flex items-center gap-1">
                        {Array.from({ length: totalPages }, (_, i) => i + 1)
                          .filter(page => {
                            // Mostrar primera, última, actual y adyacentes
                            if (page === 1 || page === totalPages) return true
                            if (Math.abs(page - memberPage) <= 1) return true
                            return false
                          })
                          .map((page, idx, arr) => (
                            <>
                              {idx > 0 && arr[idx - 1] !== page - 1 && (
                                <span key={`ellipsis-${page}`} className="px-2 text-muted-foreground">...</span>
                              )}
                              <button
                                key={page}
                                onClick={() => setMemberPage(page)}
                                className={`min-w-[32px] h-8 rounded-lg text-sm font-medium transition-colors ${
                                  memberPage === page
                                    ? 'bg-primary text-primary-foreground'
                                    : 'bg-muted hover:bg-muted/80 text-foreground'
                                }`}
                              >
                                {page}
                              </button>
                            </>
                          ))}
                      </div>
                      <button
                        onClick={() => setMemberPage(p => Math.min(totalPages, p + 1))}
                        disabled={memberPage === totalPages}
                        className="p-2 rounded-lg bg-muted hover:bg-muted/80 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  )}

                  {/* Info de resultados */}
                  <p className="text-center text-sm text-muted-foreground mt-4">
                    {memberTotal} {memberTotal === 1 ? 'miembro' : 'miembros'}
                    {memberSearch && ` encontrados`}
                  </p>
                </>
              )
            })()}
          </div>
        )}

        {activeTab === 'events' && (
          <div>
            {/* Filtros */}
            <div className="flex items-center justify-between gap-2 mb-6">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setEventFilter('upcoming')}
                  className={`px-4 py-2 rounded-full font-medium text-sm transition-colors ${
                    eventFilter === 'upcoming'
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground hover:bg-muted/80'
                  }`}
                >
                  Próximos
                </button>
                <button
                  onClick={() => setEventFilter('past')}
                  className={`px-4 py-2 rounded-full font-medium text-sm transition-colors ${
                    eventFilter === 'past'
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground hover:bg-muted/80'
                  }`}
                >
                  Pasados
                </button>
                <button
                  onClick={() => setEventFilter('all')}
                  className={`px-4 py-2 rounded-full font-medium text-sm transition-colors ${
                    eventFilter === 'all'
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground hover:bg-muted/80'
                  }`}
                >
                  Todos
                </button>
              </div>

              {isMember && (
                <button
                  onClick={() => setShowEventForm(true)}
                  className="inline-flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2 rounded-full font-medium hover:opacity-90 transition-opacity text-sm"
                >
                  <Plus className="h-4 w-4" />
                  Nuevo evento
                </button>
              )}
            </div>

            {/* Lista de eventos */}
            {(() => {
              const filteredEvents = events.filter(event => {
                if (eventFilter === 'all') return true
                const status = getEventStatus(event)
                const isPast = status === 'completed' || status === 'cancelled'
                return eventFilter === 'past' ? isPast : !isPast
              })
              // Llegan en orden ascendente; de los pasados interesa el más reciente
              if (eventFilter === 'past') filteredEvents.reverse()

              return (
                <>
                  {!canViewContent ? (
                    <div className="text-center py-16 bg-card rounded-xl border border-border border-dashed">
                      <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center mx-auto mb-4">
                        <Lock className="h-8 w-8 text-muted-foreground" />
                      </div>
                      <h3 className="text-lg font-semibold text-foreground mb-2">
                        Canal privado
                      </h3>
                      <p className="text-muted-foreground">
                        Solo entran las personas que agregue un administrador del canal
                      </p>
                    </div>
                  ) : filteredEvents.length > 0 ? (
                    <div className="space-y-4">
                      {filteredEvents.map((event) => (
                        <EventCard key={event.id} event={event} />
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-16 bg-card rounded-xl border border-border border-dashed">
                      <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center mx-auto mb-4">
                        <Calendar className="h-8 w-8 text-muted-foreground" />
                      </div>
                      <p className="text-muted-foreground text-lg mb-4">
                        {eventFilter === 'upcoming' 
                          ? 'No hay eventos próximos' 
                          : eventFilter === 'past'
                          ? 'No hay eventos pasados'
                          : 'No hay eventos aún'}
                      </p>
                      {isMember && eventFilter !== 'past' && (
                        <button
                          onClick={() => setShowEventForm(true)}
                          className="inline-flex items-center gap-2 text-primary hover:underline font-medium"
                        >
                          <Plus className="h-4 w-4" />
                          Crear el primer evento
                        </button>
                      )}
                    </div>
                  )}
                </>
              )
            })()}
          </div>
        )}

        {showEventForm && group && user && (
          <EventForm
            groupId={group.id}
            groupSlug={slug}
            userId={user.id}
            onClose={() => setShowEventForm(false)}
            onSuccess={refreshEvents}
          />
        )}
      </div>
    </main>
  )
}
