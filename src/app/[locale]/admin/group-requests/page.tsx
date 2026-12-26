'use client'

import { createClient } from '@/lib/supabase/client'
import { ListMotion } from '@/components/motion/ListMotion'
import { Pending } from '@/components/motion/Pending'
import { Presence } from '@/components/motion/Presence'
import { Dialog } from '@/components/ui/Dialog'
import { getDbErrorMessage } from '@/lib/db-errors'
import { toast } from '@/lib/feedback'
import { Link, useRouter } from '@/i18n/navigation'
import { startNavigation } from '@/lib/motion'
import { useEffect, useState } from 'react'
import { Check, X, ArrowLeft, Clock, Shield, User as UserIcon } from 'lucide-react'
import type { Tables } from '@/types/database'

export const dynamic = 'force-dynamic'

type GroupRequest = Tables<'group_creation_requests'> & {
  requester: { name: string | null; username: string | null } | null
}

export default function GroupRequestsAdminPage() {
  const router = useRouter()
  const [requests, setRequests] = useState<GroupRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [userId, setUserId] = useState<string | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [processingId, setProcessingId] = useState<string | null>(null)
  const [processingAction, setProcessingAction] = useState<'approve' | 'reject' | null>(null)
  const [rejectionReason, setRejectionReason] = useState('')
  const [showRejectionModal, setShowRejectionModal] = useState<string | null>(null)
  const supabase = createClient()

  useEffect(() => {
    const checkAdminAndFetch = async () => {
      const { data: { user: currentUser } } = await supabase.auth.getUser()
      
      if (!currentUser) {
        startNavigation()
        router.push('/')
        return
      }

      setUserId(currentUser.id)

      // Check if user is admin
      const { data: userData } = await supabase
        .from('users')
        .select('is_admin')
        .eq('id', currentUser.id)
        .single()

      if (!userData?.is_admin) {
        toast.error('No tienes permisos para acceder a esta página')
        startNavigation()
        router.push('/')
        return
      }

      setIsAdmin(true)

      // Fetch pending requests with requester info
      const { data: requestsData } = await supabase
        .from('group_creation_requests')
        .select(`
          *,
          requester:users!requested_by(name, username)
        `)
        .eq('status', 'pending')
        .order('created_at', { ascending: true })

      setRequests(requestsData || [])
      setLoading(false)
    }

    checkAdminAndFetch()
  }, [supabase, router])

  const handleApprove = async (requestId: string) => {
    if (!userId) return
    
    setProcessingId(requestId)
    setProcessingAction('approve')

    try {
      const { error } = await supabase.rpc('approve_group_request', {
        request_id: requestId,
        admin_id: userId
      })

      if (error) throw error

      // Remove from list
      setRequests(prev => prev.filter(r => r.id !== requestId))
      toast.success('Canal aprobado')
    } catch (error) {
      console.error('Error approving request:', error)
      toast.error(getDbErrorMessage(error, 'Error al aprobar el canal'))
    } finally {
      setProcessingId(null)
    }
  }

  const handleReject = async (requestId: string) => {
    if (!userId) return
    
    if (!rejectionReason.trim()) {
      toast.error('Por favor proporciona un motivo de rechazo')
      return
    }

    setProcessingId(requestId)
    setProcessingAction('reject')

    try {
      const { error } = await supabase.rpc('reject_group_request', {
        request_id: requestId,
        admin_id: userId,
        reason: rejectionReason.trim()
      })

      if (error) throw error

      // Remove from list
      setRequests(prev => prev.filter(r => r.id !== requestId))
      setShowRejectionModal(null)
      setRejectionReason('')
      toast.success('Solicitud rechazada')
    } catch (error) {
      console.error('Error rejecting request:', error)
      toast.error(getDbErrorMessage(error, 'Error al rechazar la solicitud'))
    } finally {
      setProcessingId(null)
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-background">
        <div aria-hidden className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="skeleton mb-6 h-6 w-36" />
          <div className="mb-8 flex items-center gap-3">
            <div className="skeleton h-12 w-12 rounded-xl" />
            <div>
              <div className="skeleton h-8 w-64" />
              <div className="skeleton mt-1 h-5 w-56" />
            </div>
          </div>
          <div className="space-y-4">
            {[1, 2, 3].map(i => (
              <div key={i} className="skeleton h-56 rounded-xl" />
            ))}
          </div>
        </div>
      </main>
    )
  }

  if (!isAdmin) {
    return null
  }

  return (
    <main className="fade-in min-h-screen bg-background">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Link 
          href="/" 
          className="inline-flex items-center gap-2 text-muted-foreground transition-colors hover:text-foreground mb-6"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver al inicio
        </Link>

        <div className="flex items-center gap-3 mb-8">
          <div className="w-12 h-12 bg-primary/10 rounded-xl flex items-center justify-center">
            <Shield className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Panel de Administración</h1>
            <p className="text-muted-foreground">Solicitudes de canales anteriores</p>
          </div>
        </div>

        <ListMotion className="space-y-4">
        {requests.length === 0 ? (
          <div key="empty" className="bg-card border border-border rounded-xl p-12 text-center">
            <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center mx-auto mb-4">
              <Clock className="h-8 w-8 text-muted-foreground" />
            </div>
            <h2 className="text-xl font-semibold text-foreground mb-2">
              No hay solicitudes pendientes
            </h2>
            <p className="text-muted-foreground">
              Los canales nuevos se crean al instante. Aquí solo aparecen las solicitudes antiguas.
            </p>
          </div>
        ) : (
          requests.map((request) => (
              <div 
                key={request.id} 
                className="bg-card border border-border rounded-xl p-6"
              >
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 mb-4">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="text-lg font-semibold text-foreground">
                        {request.name}
                      </h3>
                      <span className="px-2 py-0.5 bg-up/10 text-up rounded-full text-xs font-medium">
                        Pendiente
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground mb-2">
                      /{request.slug}
                    </p>
                    <p className="text-foreground text-sm mb-3">
                      {request.description}
                    </p>
                    <div className="flex items-center gap-4 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <UserIcon className="h-3.5 w-3.5" />
                         Solicitado por: {request.requester?.name || request.requester?.username || 'usuario'}
                      </span>
                      <span>
                        {new Date(request.created_at).toLocaleDateString('es-ES', {
                          day: 'numeric',
                          month: 'long',
                          year: 'numeric'
                        })}
                      </span>
                      <span className={request.is_public ? 'text-success' : 'text-up'}>
                        {request.is_public ? 'Público' : 'Privado'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-4 border-t border-border">
                  <button
                    onClick={() => handleApprove(request.id)}
                    disabled={processingId === request.id}
                    className="btn btn-primary"
                  >
                    <Pending on={processingId === request.id && processingAction === 'approve'}>
                      <Check className="h-4 w-4" />
                      Aprobar
                    </Pending>
                  </button>
                  <button
                    onClick={() => setShowRejectionModal(request.id)}
                    disabled={processingId === request.id}
                    className="btn btn-outline"
                  >
                    <X className="h-4 w-4" />
                    Rechazar
                  </button>
                </div>
              </div>
          ))
        )}
        </ListMotion>

        {/* Rejection Modal */}
        <Presence>
        {showRejectionModal && (
          <Dialog
            title="Rechazar solicitud"
            dismissible={false}
            onClose={() => {
              setShowRejectionModal(null)
              setRejectionReason('')
            }}
          >
            <p className="mb-4 mt-2 text-sm text-muted-foreground">
              Quien la envió verá el motivo.
            </p>
              <textarea
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                aria-label="Motivo del rechazo"
                placeholder="Motivo del rechazo"
                className="field resize-none mb-4"
                rows={3}
              />
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => {
                    setShowRejectionModal(null)
                    setRejectionReason('')
                  }}
                  className="btn btn-outline"
                >
                  Cancelar
                </button>
                <button
                  onClick={() => handleReject(showRejectionModal)}
                  disabled={!rejectionReason.trim() || processingId === showRejectionModal}
                  className="btn btn-danger"
                >
                  <Pending on={processingId === showRejectionModal}>Confirmar rechazo</Pending>
                </button>
              </div>
          </Dialog>
        )}
        </Presence>
      </div>
    </main>
  )
}
