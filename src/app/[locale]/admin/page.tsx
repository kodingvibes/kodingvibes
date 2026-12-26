'use client'

import { createClient } from '@/lib/supabase/client'
import { ListMotion } from '@/components/motion/ListMotion'
import { Pending } from '@/components/motion/Pending'
import { Collapse, Presence } from '@/components/motion/Presence'
import { SlidingIndicator } from '@/components/motion/SlidingIndicator'
import { SwapMotion } from '@/components/motion/SwapMotion'
import { Dialog } from '@/components/ui/Dialog'
import { getDbErrorMessage } from '@/lib/db-errors'
import { confirmAction, toast } from '@/lib/feedback'
import { Link, useRouter } from '@/i18n/navigation'
import { startNavigation } from '@/lib/motion'
import { useEffect, useState, useCallback } from 'react'
import { 
  Shield, AlertTriangle, Check, X, Ban, Clock, 
  User as UserIcon, ArrowLeft, Search
} from 'lucide-react'
import type { Tables } from '@/types/database'

export const dynamic = 'force-dynamic'

type ModerationRequest = Tables<'moderation_requests'> & {
  requester: { name: string | null; username: string | null } | null
  post: { title: string; user_id: string } | null
  group: { name: string; slug: string } | null
}

type UserBan = Tables<'user_bans'> & {
  user: { name: string | null; username: string | null } | null
  banner: { name: string | null; username: string | null } | null
}

type UserSearch = {
  id: string
  email: string
  username: string | null
  name: string | null
  is_admin: boolean
  created_at: string
}

export default function AdminDashboardPage() {
  const router = useRouter()
  const [moderationRequests, setModerationRequests] = useState<ModerationRequest[]>([])
  const [activeBans, setActiveBans] = useState<UserBan[]>([])
  const [loading, setLoading] = useState(true)
  const [isAdmin, setIsAdmin] = useState(false)
  const [processingId, setProcessingId] = useState<string | null>(null)
  const [processingAction, setProcessingAction] = useState<'approve' | 'reject' | null>(null)
  const [activeTab, setActiveTab] = useState<'moderation' | 'bans' | 'users'>('moderation')
  const [adminNotes, setAdminNotes] = useState('')
  const [showNotesModal, setShowNotesModal] = useState<string | null>(null)
  
  // Ban modal states
  const [showBanModal, setShowBanModal] = useState(false)
  const [banUserId, setBanUserId] = useState<string | null>(null)
  const [banReason, setBanReason] = useState('')
  const [banType, setBanType] = useState<'permanent' | 'temporary'>('temporary')
  const [banDuration, setBanDuration] = useState('7') // días
  
  // User search
  const [userSearch, setUserSearch] = useState('')
  const [searchResults, setSearchResults] = useState<UserSearch[] | null>(null)
  const [searchCount, setSearchCount] = useState(0)
  const [searching, setSearching] = useState(false)
  
  const supabase = createClient()

  const fetchData = useCallback(async () => {
    const [{ data: requestsData }, { data: bansData }] = await Promise.all([
      supabase
        .from('moderation_requests')
        .select(`
          *,
          requester:users!requested_by(name, username),
          post:posts(title, user_id),
          group:groups(name, slug)
        `)
        .eq('status', 'pending')
        .order('created_at', { ascending: true }),
      supabase
        .from('user_bans')
        .select(`
          *,
          user:users!user_id(name, username),
          banner:users!banned_by(name, username)
        `)
        .eq('is_active', true)
        .order('created_at', { ascending: false }),
    ])

    setModerationRequests(requestsData || [])
    setActiveBans(bansData || [])
    setLoading(false)
  }, [supabase])

  useEffect(() => {
    const checkAdminAndFetch = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      
      if (!user) {
        startNavigation()
        router.push('/')
        return
      }

      // Check if user is admin
      const { data: userData } = await supabase
        .from('users')
        .select('is_admin')
        .eq('id', user.id)
        .single()

      if (!userData?.is_admin) {
        toast.error('No tienes permisos para acceder a esta página')
        startNavigation()
        router.push('/')
        return
      }

      setIsAdmin(true)
      await fetchData()
    }

    checkAdminAndFetch()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router, fetchData])

  const handleApproveModeration = async (requestId: string) => {
    setProcessingId(requestId)
    setProcessingAction('approve')

    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return

      const { error } = await supabase.rpc('approve_moderation_request', {
        request_id: requestId,
        admin_id: user.id,
        notes: adminNotes || undefined
      })

      if (error) throw error

      setModerationRequests(prev => prev.filter(r => r.id !== requestId))
      setShowNotesModal(null)
      setAdminNotes('')
      toast.success('Petición aprobada y post eliminado')
    } catch (error) {
      console.error('Error:', error)
      toast.error(getDbErrorMessage(error, 'Error al aprobar la petición'))
    } finally {
      setProcessingId(null)
    }
  }

  const handleRejectModeration = async (requestId: string) => {
    if (!adminNotes.trim()) {
      toast.error('Por favor proporciona una nota explicando el rechazo')
      return
    }

    setProcessingId(requestId)
    setProcessingAction('reject')

    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return

      const { error } = await supabase.rpc('reject_moderation_request', {
        request_id: requestId,
        admin_id: user.id,
        notes: adminNotes
      })

      if (error) throw error

      setModerationRequests(prev => prev.filter(r => r.id !== requestId))
      setShowNotesModal(null)
      setAdminNotes('')
      toast.success('Petición rechazada')
    } catch (error) {
      console.error('Error:', error)
      toast.error(getDbErrorMessage(error, 'Error al rechazar la petición'))
    } finally {
      setProcessingId(null)
    }
  }

  const handleBanUser = async () => {
    if (!banUserId || !banReason.trim()) {
      toast.error('Por favor completa todos los campos')
      return
    }

    setProcessingId(banUserId)

    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return

      let expiresAt = null
      if (banType === 'temporary') {
        const days = parseInt(banDuration)
        expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
      }

      const { error } = await supabase.rpc('ban_user', {
        target_user_id: banUserId,
        admin_id: user.id,
        ban_reason: banReason,
        ban_type_val: banType,
        expires_at_val: expiresAt || undefined
      })

      if (error) throw error

      await fetchData()
      setShowBanModal(false)
      setBanUserId(null)
      setBanReason('')
      setBanType('temporary')
      setBanDuration('7')
      toast.success('Usuario suspendido')
    } catch (error) {
      console.error('Error:', error)
      toast.error(getDbErrorMessage(error, 'Error al suspender usuario'))
    } finally {
      setProcessingId(null)
    }
  }

  const handleUnbanUser = async (userId: string) => {
    if (!(await confirmAction('¿Quitar la suspensión de este usuario?', 'Quitar suspensión'))) {
      return
    }

    setProcessingId(userId)

    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return

      const { error } = await supabase.rpc('unban_user', {
        target_user_id: userId,
        admin_id: user.id,
        unban_reason_val: 'Apelación aprobada por admin'
      })

      if (error) throw error

      await fetchData()
      toast.success('Suspensión removida')
    } catch (error) {
      console.error('Error:', error)
      toast.error(getDbErrorMessage(error, 'Error al remover suspensión'))
    } finally {
      setProcessingId(null)
    }
  }

  const handleUserSearch = async () => {
    if (!userSearch.trim()) return

    setSearching(true)
    try {
      const { data, error } = await supabase.rpc('admin_search_users', { p_search: userSearch })

      if (error) throw error
      setSearchResults(data || [])
      setSearchCount((count) => count + 1)
    } catch (error) {
      console.error('Error:', error)
      toast.error(getDbErrorMessage(error, 'Error al buscar usuarios'))
    } finally {
      setSearching(false)
    }
  }

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleString('es-ES', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  const getDisplayName = (user: { name: string | null; username: string | null } | null) => {
    if (!user) return 'Usuario desconocido'
    return user.username || user.name || 'usuario'
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-background">
        <p role="status" className="sr-only">Cargando...</p>
        <div aria-hidden className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="mb-8">
            <div className="skeleton mb-4 h-5 w-36" />
            <div className="skeleton h-9 w-80 max-w-full" />
            <div className="skeleton mt-1 h-6 w-72 max-w-full" />
          </div>
          <div className="mb-6 flex gap-2 border-b border-border px-4 py-3">
            <div className="skeleton h-[22px] w-28" />
            <div className="skeleton ml-6 h-[22px] w-32" />
            <div className="skeleton ml-6 h-[22px] w-20" />
          </div>
          <div className="space-y-4">
            <div className="skeleton h-64" />
            <div className="skeleton h-64" />
          </div>
        </div>
      </main>
    )
  }

  if (!isAdmin) return null

  return (
    <main className="fade-in min-h-screen bg-background">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground mb-4"
          >
            <ArrowLeft className="w-4 h-4" />
            Volver al inicio
          </Link>
          
          <div className="flex items-center gap-4">
            <div>
              <h1 className="text-3xl font-bold text-foreground">Panel de Administración</h1>
              <p className="text-muted-foreground mt-1">
                Gestiona peticiones de moderación y usuarios
              </p>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="relative flex items-center gap-2 mb-6 border-b border-border">
          <SlidingIndicator className="border-b-2 border-primary" />
          <button
            onClick={() => setActiveTab('moderation')}
            aria-pressed={activeTab === 'moderation'}
            className={`relative flex items-center gap-2 px-4 py-3 font-medium text-sm border-b-2 transition-colors ${
              activeTab === 'moderation'
                ? 'indicated border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <AlertTriangle className="h-4 w-4" />
            <span>
              Peticiones (<SwapMotion as="span" id={String(moderationRequests.length)} className="inline-block">{moderationRequests.length}</SwapMotion>)
            </span>
          </button>
          <button
            onClick={() => setActiveTab('bans')}
            aria-pressed={activeTab === 'bans'}
            className={`relative flex items-center gap-2 px-4 py-3 font-medium text-sm border-b-2 transition-colors ${
              activeTab === 'bans'
                ? 'indicated border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Ban className="h-4 w-4" />
            <span>
              Suspensiones (<SwapMotion as="span" id={String(activeBans.length)} className="inline-block">{activeBans.length}</SwapMotion>)
            </span>
          </button>
          <button
            onClick={() => setActiveTab('users')}
            aria-pressed={activeTab === 'users'}
            className={`relative flex items-center gap-2 px-4 py-3 font-medium text-sm border-b-2 transition-colors ${
              activeTab === 'users'
                ? 'indicated border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <UserIcon className="h-4 w-4" />
            Usuarios
          </button>
        </div>

        <SwapMotion id={activeTab} className="min-h-[60vh]">
        {/* Moderation Requests Tab */}
        {activeTab === 'moderation' && (
          <ListMotion className="space-y-4">
            {moderationRequests.length === 0 ? (
              <div key="empty" className="text-center py-12 bg-card border border-border rounded-xl">
                <Check className="w-12 h-12 text-success mx-auto mb-4" />
                <p className="text-lg font-medium text-foreground">No hay peticiones pendientes</p>
                <p className="text-sm text-muted-foreground mt-1">
                  Todas las peticiones de moderación han sido procesadas
                </p>
              </div>
            ) : (
              moderationRequests.map((request) => (
                <div
                  key={request.id}
                  className="bg-card border border-border rounded-xl p-6 hover:border-primary/50 transition-colors"
                >
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="px-2 py-1 bg-up/10 text-up text-xs font-medium rounded">
                          {request.group?.name || 'Canal desconocido'}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {formatDate(request.created_at)}
                        </span>
                      </div>
                      <h3 className="text-lg font-semibold text-foreground mb-2">
                        {request.post?.title || 'Post eliminado'}
                      </h3>
                      <p className="text-sm text-muted-foreground mb-3">
                        Solicitado por: <span className="font-medium text-foreground">
                          @{getDisplayName(request.requester)}
                        </span>
                      </p>
                      <div className="bg-muted/50 p-3 rounded-lg">
                        <p className="text-sm font-medium text-foreground mb-1">Motivo:</p>
                        <p className="text-sm text-muted-foreground">{request.reason}</p>
                      </div>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-2 pt-4 border-t border-border">
                    <button
                      onClick={() => setShowNotesModal(request.id)}
                      className="btn btn-primary flex-1"
                      disabled={processingId === request.id}
                    >
                      <Check className="w-4 h-4" />
                      Aprobar
                    </button>
                    <button
                      onClick={() => {
                        setShowNotesModal(request.id)
                        setAdminNotes('')
                      }}
                      className="btn btn-danger flex-1"
                      disabled={processingId === request.id}
                    >
                      <X className="w-4 h-4" />
                      Rechazar
                    </button>
                    <Link
                      href={`/post/${request.post_id}`}
                      target="_blank"
                      className="btn btn-outline"
                    >
                      Ver post
                    </Link>
                  </div>
                </div>
              ))
            )}
          </ListMotion>
        )}

        {/* Bans Tab */}
        {activeTab === 'bans' && (
          <ListMotion className="space-y-4">
            {activeBans.length === 0 ? (
              <div key="empty" className="text-center py-12 bg-card border border-border rounded-xl">
                <Ban className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-50" />
                <p className="text-lg font-medium text-foreground">No hay suspensiones activas</p>
              </div>
            ) : (
              activeBans.map((ban) => (
                <div
                  key={ban.id}
                  className="bg-card border border-border rounded-xl p-6"
                >
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <span className={`px-2 py-1 text-xs font-medium rounded ${
                          ban.ban_type === 'permanent'
                            ? 'bg-destructive/10 text-destructive'
                            : 'bg-up/10 text-up'
                        }`}>
                          {ban.ban_type === 'permanent' ? 'Permanente' : 'Temporal'}
                        </span>
                        {ban.ban_type === 'temporary' && ban.expires_at && (
                          <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            Expira: {formatDate(ban.expires_at)}
                          </span>
                        )}
                      </div>
                      <h3 className="text-lg font-semibold text-foreground mb-2">
                        @{getDisplayName(ban.user)}
                      </h3>
                      <p className="text-sm text-muted-foreground mb-2">
                        Suspendido por: @{getDisplayName(ban.banner)}
                      </p>
                      <p className="text-xs text-muted-foreground mb-3">
                        {formatDate(ban.created_at)}
                      </p>
                      <div className="bg-muted/50 p-3 rounded-lg">
                        <p className="text-sm font-medium text-foreground mb-1">Motivo:</p>
                        <p className="text-sm text-muted-foreground">{ban.reason}</p>
                      </div>
                    </div>
                  </div>
                  
                  <button
                    onClick={() => handleUnbanUser(ban.user_id)}
                    className="btn btn-primary w-full"
                    disabled={processingId === ban.user_id}
                  >
                    <Pending on={processingId === ban.user_id}>
                      <Check className="w-4 h-4" />
                      Quitar suspensión
                    </Pending>
                  </button>
                </div>
              ))
            )}
          </ListMotion>
        )}

        {/* Users Tab */}
        {activeTab === 'users' && (
          <div>
            {/* Search */}
            <div className="bg-card border border-border rounded-xl p-6 mb-6">
              <h2 className="text-lg font-semibold text-foreground mb-4">Buscar Usuario</h2>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && handleUserSearch()}
                  placeholder="Email, username o nombre..."
                  className="field flex-1"
                />
                <button
                  onClick={handleUserSearch}
                  disabled={searching}
                  className="btn btn-primary"
                >
                  <Pending on={searching}>
                    <Search className="w-4 h-4" />
                    Buscar
                  </Pending>
                </button>
              </div>
            </div>

            {/* Results */}
            <SwapMotion
              id={String(searchCount)}
              className={`transition-opacity duration-150 ${searching ? 'opacity-50' : ''}`}
            >
            {searchResults?.length === 0 && (
              <p className="text-center py-8 text-muted-foreground">Sin resultados</p>
            )}

            {searchResults && searchResults.length > 0 && (
              <div className="space-y-4">
                {searchResults.map((user) => (
                  <div
                    key={user.id}
                    className="bg-card border border-border rounded-xl p-6"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <h3 className="text-lg font-semibold text-foreground">
                            @{user.username || 'sin_username'}
                          </h3>
                          {user.is_admin && (
                            <span className="px-2 py-1 bg-primary/10 text-primary text-xs font-medium rounded flex items-center gap-1">
                              <Shield className="w-3 h-3" />
                              Admin
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground mb-1">{user.email}</p>
                        {user.name && (
                          <p className="text-sm text-muted-foreground">{user.name}</p>
                        )}
                        <p className="text-xs text-muted-foreground mt-2">
                          Registrado: {formatDate(user.created_at)}
                        </p>
                      </div>
                      
                      {!user.is_admin && (
                        <button
                          onClick={() => {
                            setBanUserId(user.id)
                            setShowBanModal(true)
                          }}
                          className="btn btn-danger"
                        >
                          <Ban className="w-4 h-4" />
                          Suspender
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
            </SwapMotion>
          </div>
        )}

        </SwapMotion>

        {/* Notes Modal */}
        <Presence>
        {showNotesModal && (
          <Dialog
            title="Resolver petición"
            dismissible={false}
            onClose={() => {
              setShowNotesModal(null)
              setAdminNotes('')
            }}
          >
            <p className="mb-4 mt-2 text-sm text-muted-foreground">
              Al aprobar se elimina el post. Para rechazar, explica el motivo.
            </p>
              <textarea
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                aria-label="Nota sobre la decisión"
                placeholder="Nota sobre la decisión"
                className="field min-h-[100px] mb-4"
              />
              <div className="flex gap-2">
                <button
                  onClick={() => handleApproveModeration(showNotesModal)}
                  disabled={processingId === showNotesModal}
                  className="btn btn-primary flex-1"
                >
                  <Pending on={processingId === showNotesModal && processingAction === 'approve'}>
                    Aprobar
                  </Pending>
                </button>
                <button
                  onClick={() => handleRejectModeration(showNotesModal)}
                  disabled={processingId === showNotesModal}
                  className="btn btn-danger flex-1"
                >
                  <Pending on={processingId === showNotesModal && processingAction === 'reject'}>
                    Rechazar
                  </Pending>
                </button>
                <button
                  onClick={() => {
                    setShowNotesModal(null)
                    setAdminNotes('')
                  }}
                  className="btn btn-outline"
                >
                  Cancelar
                </button>
              </div>
          </Dialog>
        )}
        </Presence>

        {/* Ban Modal */}
        <Presence>
        {showBanModal && (
          <Dialog
            title="Suspender usuario"
            dismissible={false}
            onClose={() => {
              setShowBanModal(false)
              setBanUserId(null)
              setBanReason('')
              setBanType('temporary')
            }}
          >
              <div className="mb-4 mt-4">
                <div>
                  <label className="block text-sm font-medium text-foreground mb-2">
                    Tipo de suspensión
                  </label>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setBanType('temporary')}
                      aria-pressed={banType === 'temporary'}
                      className={`flex-1 px-4 py-2 rounded-lg font-medium transition-colors ${
                        banType === 'temporary'
                          ? 'bg-up text-white dark:text-background'
                          : 'bg-muted text-muted-foreground hover:bg-muted/80'
                      }`}
                    >
                      Temporal
                    </button>
                    <button
                      onClick={() => setBanType('permanent')}
                      aria-pressed={banType === 'permanent'}
                      className={`flex-1 px-4 py-2 rounded-lg font-medium transition-colors ${
                        banType === 'permanent'
                          ? 'bg-destructive text-white dark:text-background'
                          : 'bg-muted text-muted-foreground hover:bg-muted/80'
                      }`}
                    >
                      Permanente
                    </button>
                  </div>
                </div>

                <Collapse open={banType === 'temporary'}>
                  <div className="pt-4">
                    <label className="block text-sm font-medium text-foreground mb-2">
                      Duración (días)
                    </label>
                    <select
                      value={banDuration}
                      onChange={(e) => setBanDuration(e.target.value)}
                      className="field"
                    >
                      <option value="1">1 día</option>
                      <option value="3">3 días</option>
                      <option value="7">7 días</option>
                      <option value="14">14 días</option>
                      <option value="30">30 días</option>
                    </select>
                  </div>
                </Collapse>

                <div className="mt-4">
                  <label className="block text-sm font-medium text-foreground mb-2">
                    Motivo *
                  </label>
                  <textarea
                    value={banReason}
                    onChange={(e) => setBanReason(e.target.value)}
                    placeholder="Explica el motivo de la suspensión..."
                    className="field min-h-[100px]"
                    required
                  />
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={handleBanUser}
                  disabled={processingId === banUserId}
                  className="btn btn-danger flex-1"
                >
                  <Pending on={processingId === banUserId}>Suspender</Pending>
                </button>
                <button
                  onClick={() => {
                    setShowBanModal(false)
                    setBanUserId(null)
                    setBanReason('')
                    setBanType('temporary')
                  }}
                  className="btn btn-outline"
                >
                  Cancelar
                </button>
              </div>
          </Dialog>
        )}
        </Presence>
      </div>
    </main>
  )
}
