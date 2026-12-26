'use client'

import { Presence } from '@/components/motion/Presence'
import { IconSwap } from '@/components/motion/IconSwap'
import { startNavigation } from '@/lib/motion'
import { useRef, useState } from 'react'
import { Check, MoreVertical, Pencil, Trash2, Link as LinkIcon } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { getDbErrorMessage } from '@/lib/db-errors'
import { confirmAction, requireAuth, toast } from '@/lib/feedback'
import { refreshPublicList } from '@/lib/revalidate'
import { Link, useRouter } from '@/i18n/navigation'

interface PostActionsProps {
  postId: string
  userId: string
  currentUserId: string | null
  isAdmin: boolean
  createdAt: string
  isDeleted: boolean
  status?: 'draft' | 'published'
  /** Sin él, al eliminar se vuelve al inicio (página del post). */
  onDelete?: () => void
}

export default function PostActions({ 
  postId, 
  userId, 
  currentUserId,
  isAdmin,
  createdAt, 
  isDeleted,
  status = 'published',
  onDelete
}: PostActionsProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [copied, setCopied] = useState(false)
  const router = useRouter()
  const supabase = createClient()
  
  const postUrl = `https://www.kodingvibes.com/post/${postId}`

  // Verificar si el usuario actual es el dueño del post
  const isOwner = currentUserId === userId
  
  // Calcular si está dentro de los 15 minutos de edición
  // Solo aplica para posts publicados; los borradores se pueden editar sin límite
  const canEdit = () => {
    if (isDeleted) return false
    
    // Admins can always edit
    if (isAdmin) return true
    
    // Drafts can be edited without time limit
    if (status === 'draft') return true
    
    // Owners can edit published posts within 15 minutes
    if (!isOwner) return false
    
    const created = new Date(createdAt)
    const now = new Date()
    const diffMinutes = (now.getTime() - created.getTime()) / (1000 * 60)
    return diffMinutes <= 15
  }

  const handleDelete = async () => {
    // El menú desaparece: al cerrar el diálogo, el foco vuelve a su botón.
    triggerRef.current?.focus()
    setIsMenuOpen(false)
    if (!(await confirmAction('¿Eliminar este post? Dejará de verse para todos.'))) {
      return
    }

    if (!currentUserId) {
      requireAuth()
      return
    }

    setIsDeleting(true)
    
    try {
      const { data, error } = await supabase
        .from('posts')
        .update({ 
          is_deleted: true, 
          deleted_at: new Date().toISOString() 
        })
        .eq('id', postId)
        .select('id')

      if (error) {
        console.error('Error deleting post:', error)
        toast.error(getDbErrorMessage(error, 'Error al eliminar el post'))
      } else if (!data || data.length === 0) {
        // RLS filters a forbidden update down to zero rows without an error.
        toast.error('No tienes permisos para eliminar este post')
      } else {
        await refreshPublicList('posts')
        toast.success('Post eliminado')
        if (onDelete) onDelete()
        else {
          startNavigation()
          router.push('/')
        }
      }
    } catch (err) {
      console.error('Unexpected error:', err)
      toast.error('Error inesperado')
    } finally {
      setIsDeleting(false)
    }
  }

  const handleShare = async () => {
    try {
      const ogUrl = `https://www.kodingvibes.com/api/og?id=${postId}&v=5`
      fetch(ogUrl, { method: 'GET', mode: 'no-cors' }).catch(() => {})

      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(postUrl)
      } else {
        const textArea = document.createElement('textarea')
        textArea.value = postUrl
        textArea.style.position = 'fixed'
        textArea.style.left = '-999999px'
        textArea.style.top = '-999999px'
        document.body.appendChild(textArea)
        textArea.focus()
        textArea.select()
        document.execCommand('copy')
        textArea.remove()
      }
      setCopied(true)
      toast.success('Enlace copiado')
      setTimeout(() => setCopied(false), 2000)
    } catch (err) {
      console.error('Error copying to clipboard:', err)
      toast.error('No se pudo copiar el enlace')
    }
  }

  // If post is deleted and user is not admin, show nothing
  if (isDeleted && !isAdmin) return null

  const editable = canEdit()
  const remainingMinutes = Math.max(0, Math.ceil(15 - (new Date().getTime() - new Date(createdAt).getTime()) / (1000 * 60)))
  
  // Check if we should show the menu at all
  const hasMenuActions = (isOwner || isAdmin) && !isDeleted

  return (
    <div className="flex items-center">
      <button onClick={handleShare} className="icon-btn h-9 w-9" aria-label="Copiar enlace del post" title="Copiar enlace">
        <IconSwap on={copied} off={<LinkIcon className="h-4 w-4" />}>
          <Check className="h-4 w-4 text-success" />
        </IconSwap>
      </button>

      {/* A la izquierda: aparece al conocerse la sesión y no desplaza el de copiar. */}
      {hasMenuActions && (
        <div className="fade-in relative -order-1">
          <button
            ref={triggerRef}
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            className="icon-btn h-9 w-9"
            aria-label="Opciones del post"
            disabled={isDeleting}
            aria-expanded={isMenuOpen}
          >
            <MoreVertical className="h-4 w-4" />
          </button>

          <Presence>{isMenuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setIsMenuOpen(false)} aria-hidden />
              <div className="menu absolute right-0 z-50 mt-1 w-56">
                {editable ? (
                  <Link href={`/post/${postId}/edit`} onClick={() => setIsMenuOpen(false)} className="menu-item">
                    <Pencil className="h-4 w-4" />
                    Editar
                    {!isAdmin && status !== 'draft' && (
                      <span className="ml-auto text-muted-foreground">quedan {remainingMinutes} min</span>
                    )}
                  </Link>
                ) : (
                  <p className="px-3 py-2 text-sm text-muted-foreground">
                    Solo se puede editar durante los primeros 15 minutos.
                  </p>
                )}
                <button onClick={handleDelete} disabled={isDeleting} className="menu-item text-destructive">
                  <Trash2 className="h-4 w-4" />
                  {isDeleting ? 'Eliminando' : 'Eliminar'}
                </button>
              </div>
            </>
          )}</Presence>
        </div>
      )}
    </div>
  )
}
