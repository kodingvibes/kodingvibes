'use client'

import { createClient } from '@/lib/supabase/client'
import { getDbErrorMessage } from '@/lib/db-errors'
import { useEffect, useRef, useState, useCallback } from 'react'
import { AutoHeight } from './motion/AutoHeight'
import { ListMotion } from './motion/ListMotion'
import { Pending } from './motion/Pending'
import { Collapse, Presence } from './motion/Presence'
import { SwapMotion } from './motion/SwapMotion'
import MarkdownContent, { preloadCodeBlock } from './MarkdownContent'
import ImageHostWarning from './ImageHostWarning'
import VoteControl from './VoteControl'
import { UserAvatar } from './ui/Avatar'
import { Send, Eye, MoreVertical, Trash2 } from 'lucide-react'
import { canAnimate, NAVIGATE_END_EVENT } from '@/lib/motion'
import { confirmAction, requireAuth, toast } from '@/lib/feedback'
import { plural, timeAgo } from '@/lib/format'
import { validateString, checkUserRateLimit } from '@/lib/security/validation'
import { Link } from '@/i18n/navigation'
import { getPublicProfileHref } from '@/lib/profile'

type CommentUser = {
  name: string | null
  username: string | null
  avatar_url?: string | null
}

interface Comment {
  id: string
  content: string
  created_at: string
  user_id: string
  parent_id: string | null
  vote_count: number
  users: {
    name: string | null
    username: string | null
    avatar_url?: string | null
  } | null
  is_deleted?: boolean
  replies?: Comment[]
}

interface CommentSectionProps {
  postId: string
  isAdmin: boolean
  currentUserId: string | null
}

interface CommentItemProps {
  comment: Comment
  depth?: number
  dimmed?: boolean
  currentUserId: string | null
  isAdmin: boolean
  replyTo: string | null
  /** Qué formulario se está enviando: 'root' o el comentario al que responde. */
  submitting: string | null
  onReplyClick: (commentId: string) => void
  onSubmitReply: (content: string, commentId: string) => void
  onVote: (commentId: string, value: number) => void
  onDelete: (commentId: string) => void
  deletingId: string | null
  userVotes: Map<string, number>
  votesReady: boolean
  voteLoading: string | null
  children?: React.ReactNode
}

// A negative score hides a comment until the reader asks for it. Deleted ones
// already show a placeholder, so there is nothing to hide.
const isHiddenByVotes = (comment: Comment) => comment.vote_count < 0 && !comment.is_deleted

const flattenComments = (comments: Comment[]): Comment[] =>
  comments.flatMap(comment => [comment, ...flattenComments(comment.replies || [])])

// Pasado el tercer nivel no se sangra más: en móvil no quedaría ancho para leer.
const threadClass = (depth: number) =>
  depth <= 3 ? 'ml-2.5 border-l-2 border-border pl-4 sm:ml-3 sm:pl-6' : ''

// The text lives here and not in CommentSection so that typing a reply does not
// re-render the whole thread.
const ReplyForm = ({
  loading,
  onSubmit
}: {
  loading: boolean
  onSubmit: (content: string) => void
}) => {
  const [content, setContent] = useState('')

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit(content)
      }}
      className="pt-3"
    >
      <textarea
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder="Escribe tu respuesta"
        autoFocus
        aria-label="Tu respuesta"
        className="field resize-y"
        rows={3}
        required
      />
      <ImageHostWarning content={content} />
      <div className="flex justify-end mt-2">
        <button
          type="submit"
          disabled={loading || !content.trim()}
          className="btn btn-primary"
        >
          <Pending on={loading}>
            <Send className="h-4 w-4" />
            Responder
          </Pending>
        </button>
      </div>
    </form>
  )
}

const CommentItem = ({
  comment,
  depth = 0,
  dimmed = false,
  currentUserId,
  isAdmin,
  replyTo,
  submitting,
  onReplyClick,
  onSubmitReply,
  onVote,
  onDelete,
  deletingId,
  userVotes,
  votesReady,
  voteLoading,
  children
}: CommentItemProps) => {
  const [menuOpen, setMenuOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const voteDisabled = voteLoading === comment.id || !votesReady
  const isDeleting = deletingId === comment.id
  const profileHref = getPublicProfileHref(comment.users?.username, comment.user_id)
  const isOwner = currentUserId === comment.user_id
  const canModerate = isAdmin || isOwner
  const isDeleted = comment.is_deleted === true

  const author = `@${comment.users?.username || comment.users?.name || 'anónimo'}`

  const handleDelete = async () => {
    triggerRef.current?.focus()
    setMenuOpen(false)
    const confirmed = await confirmAction(
      isOwner ? '¿Eliminar tu comentario?' : '¿Eliminar este comentario como administrador?'
    )
    if (confirmed) onDelete(comment.id)
  }

  return (
    <div className={depth > 0 ? threadClass(depth) : ''}>
      <div
        id={`comment-${comment.id}`}
        tabIndex={-1}
        aria-busy={isDeleting}
        className={`scroll-mt-20 py-4 outline-none transition-opacity duration-200 ${dimmed || isDeleting ? 'opacity-50' : ''}`}
      >
        <div className="mb-1.5 flex items-center gap-2 text-sm text-muted-foreground">
          <Link href={profileHref} prefetch={false} className="inline-flex items-center gap-2 font-semibold text-foreground hover:underline">
            <UserAvatar name={author} src={comment.users?.avatar_url} />
            {author}
          </Link>
          <time dateTime={comment.created_at}>{timeAgo(comment.created_at)}</time>
        </div>

        <AutoHeight id={isDeleted ? 'eliminado' : 'visible'}>
        {isDeleted ? (
          <p className="text-sm text-muted-foreground">Comentario eliminado</p>
        ) : (
          <MarkdownContent content={comment.content} />
        )}

        {!isDeleted && (
          <div className="mt-2 flex items-center gap-2">
            <VoteControl
              size="sm"
              votes={comment.vote_count}
              userVote={userVotes.get(comment.id) ?? null}
              onVote={(value) => onVote(comment.id, value)}
              disabled={voteDisabled}
            />
            {currentUserId && (
              <button
                onClick={() => onReplyClick(comment.id)}
                aria-expanded={replyTo === comment.id}
                className="min-w-[5.75rem] rounded-lg px-2.5 py-1.5 text-sm font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground active:scale-95"
              >
                <SwapMotion as="span" id={String(replyTo === comment.id)} className="inline-block">
                  {replyTo === comment.id ? 'Cancelar' : 'Responder'}
                </SwapMotion>
              </button>
            )}
            {canModerate && (
              <div className="relative">
                <button
                  ref={triggerRef}
                  onClick={() => setMenuOpen((open) => !open)}
                  className="icon-btn h-8 w-8"
                  aria-label="Opciones del comentario"
                  aria-expanded={menuOpen}
                >
                  <MoreVertical className="h-4 w-4" />
                </button>
                <Presence>{menuOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} aria-hidden />
                    <div className="menu absolute right-0 z-50 mt-1 w-40">
                      <button onClick={handleDelete} disabled={isDeleting} className="menu-item text-destructive">
                        <Trash2 className="h-4 w-4" />
                        Eliminar
                      </button>
                    </div>
                  </>
                )}</Presence>
              </div>
            )}
          </div>
        )}
        </AutoHeight>

        <Collapse open={replyTo === comment.id}>
          <ReplyForm loading={submitting === comment.id} onSubmit={(content) => onSubmitReply(content, comment.id)} />
        </Collapse>
      </div>

      {children}
    </div>
  )
}

const HiddenComment = ({
  comment,
  depth = 0,
  onShow,
  children
}: {
  comment: Comment
  depth?: number
  onShow: (commentId: string) => void
  children?: React.ReactNode
}) => {
  return (
    <div className={depth > 0 ? threadClass(depth) : ''}>
      <button
        onClick={() => onShow(comment.id)}
        className="flex items-center gap-2 py-3 text-sm text-muted-foreground transition hover:text-foreground active:opacity-70"
      >
        <Eye className="h-4 w-4" />
        Mostrar comentario con {plural(comment.vote_count, 'voto')}
      </button>

      {children}
    </div>
  )
}

export default function CommentSection({ postId, isAdmin, currentUserId }: CommentSectionProps) {
  const [comments, setComments] = useState<Comment[]>([])
  const [loaded, setLoaded] = useState(false)
  const [newComment, setNewComment] = useState('')
  const [replyTo, setReplyTo] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState<string | null>(null)
  // Comentario que hay que enseñar: el del enlace o el recién publicado.
  const [targetId, setTargetId] = useState<string | null>(null)
  const [retrying, setRetrying] = useState(false)
  const [userVotes, setUserVotes] = useState<Map<string, number>>(new Map())
  const [votesReady, setVotesReady] = useState(false)
  const [voteLoading, setVoteLoading] = useState<string | null>(null)
  const [visibleHidden, setVisibleHidden] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const supabase = createClient()

  const fetchUserVotes = useCallback(async () => {
    if (!currentUserId) {
      setVotesReady(true)
      return
    }

    try {
      const { data, error: voteError } = await supabase
        .from('comment_votes')
        .select('comment_id, value, comments!inner(post_id)')
        .eq('user_id', currentUserId)
        .eq('comments.post_id', postId)

      if (voteError) {
        console.error('Error fetching user votes:', voteError)
        return
      }

      if (data) {
        const voteMap = new Map<string, number>()
        data.forEach(vote => {
          voteMap.set(vote.comment_id, vote.value)
        })
        setUserVotes(voteMap)
      }
    } catch (err) {
      console.error('Unexpected error fetching user votes:', err)
    } finally {
      setVotesReady(true)
    }
  }, [supabase, postId, currentUserId])

  const fetchComments = useCallback(async () => {
    try {
      const { data, error: commentsError } = await supabase
        .from('comments')
        .select(`
          *,
          users:user_id (name, username, avatar_url)
        `)
        .eq('post_id', postId)
        .order('created_at', { ascending: true })
        .returns<Comment[]>()

      if (commentsError) {
        console.error('Error fetching comments:', commentsError)
        setError('Error al cargar los comentarios')
        return
      }

        if (data) {
          const normalizedData = data.map((comment) => ({
            ...comment,
            users: comment.users as CommentUser | null,
          }))

          const commentMap = new Map<string, Comment & { replies: Comment[] }>()
          const rootComments: Comment[] = []

          normalizedData.forEach(comment => {
            const commentWithReplies = { ...comment, vote_count: comment.vote_count || 0, replies: [] }
            commentMap.set(comment.id, commentWithReplies)
          })

          normalizedData.forEach(comment => {
            if (comment.parent_id && commentMap.has(comment.parent_id)) {
              commentMap.get(comment.parent_id)!.replies.push(commentMap.get(comment.id)!)
            } else {
            rootComments.push(commentMap.get(comment.id)!)
          }
        })

        if (normalizedData.some(comment => comment.content.includes('```'))) preloadCodeBlock()
        setError(null)
        setComments(rootComments)
        setLoaded(true)
      }
    } catch (err) {
      console.error('Unexpected error fetching comments:', err)
      setError('Error al cargar los comentarios')
    }
  }, [postId, supabase])

  useEffect(() => {
    fetchComments()
    fetchUserVotes()
  }, [fetchComments, fetchUserVotes])

  // Las notificaciones y el perfil enlazan con ?comment=ID.
  useEffect(() => {
    if (!loaded) return

    const showLinked = (refresh: boolean) => {
      const id = new URLSearchParams(window.location.search).get('comment')
      if (!id) return
      setVisibleHidden(prev => new Set(prev).add(id))
      setTargetId(id)
      // Puede ser posterior a la última carga.
      if (refresh && !document.getElementById(`comment-${id}`)) fetchComments()
    }
    showLinked(false)

    // Otra notificación del mismo post solo cambia el parámetro.
    const handleNavigated = () => showLinked(true)
    window.addEventListener(NAVIGATE_END_EVENT, handleNavigated)
    return () => window.removeEventListener(NAVIGATE_END_EVENT, handleNavigated)
  }, [loaded, fetchComments])

  useEffect(() => {
    if (!targetId) return
    const row = document.getElementById(`comment-${targetId}`)
    if (!row) return
    setTargetId(null)

    const box = row.getBoundingClientRect()
    if (box.top < 80 || box.bottom > window.innerHeight) {
      row.scrollIntoView({ block: 'center', behavior: canAnimate() ? 'smooth' : 'auto' })
    }
    row.classList.add('flash')
    setTimeout(() => row.classList.remove('flash'), 1800)
  }, [targetId, comments, visibleHidden])

  const handleRetry = async () => {
    setRetrying(true)
    await fetchComments()
    setRetrying(false)
  }

  const setUserVote = (commentId: string, value: number | null) => {
    setUserVotes(prev => {
      const next = new Map(prev)
      if (value === null) next.delete(commentId)
      else next.set(commentId, value)
      return next
    })
  }

  const handleVote = async (commentId: string, value: number) => {
    if (!currentUserId) {
      requireAuth()
      return
    }

    // Se pinta antes de que responda el servidor y se deshace si falla.
    const previous = userVotes.get(commentId) ?? null
    const next = previous === value ? null : value
    const diff = (next ?? 0) - (previous ?? 0)
    setVoteLoading(commentId)
    setUserVote(commentId, next)
    // Que no se esconda bajo el dedo de quien acaba de votarlo.
    setVisibleHidden(prev => new Set(prev).add(commentId))
    updateCommentVoteCount(commentId, diff)

    const undo = (message: string) => {
      setUserVote(commentId, previous)
      updateCommentVoteCount(commentId, -diff)
      toast.error(message)
    }

    try {
      const { error: voteError } = next === null
        ? await supabase
            .from('comment_votes')
            .delete()
            .eq('comment_id', commentId)
            .eq('user_id', currentUserId)
        : await supabase
            .from('comment_votes')
            .upsert({
              comment_id: commentId,
              user_id: currentUserId,
              value: next,
            }, {
              onConflict: 'user_id,comment_id'
            })

      if (voteError) {
        console.error('Error voting:', voteError)
        undo(getDbErrorMessage(voteError, 'No se pudo registrar tu voto'))
      }
    } catch (err) {
      console.error('Error voting:', err)
      undo('No se pudo registrar tu voto')
    } finally {
      setVoteLoading(null)
    }
  }

  const updateCommentVoteCount = (commentId: string, diff: number) => {
    setComments(prev => updateCommentInTree(prev, commentId, diff))
  }

  const updateCommentInTree = (comments: Comment[], commentId: string, diff: number): Comment[] => {
    return comments.map(comment => {
      if (comment.id === commentId) {
        return { ...comment, vote_count: comment.vote_count + diff }
      }
      if (comment.replies && comment.replies.length > 0) {
        return {
          ...comment,
          replies: updateCommentInTree(comment.replies, commentId, diff)
        }
      }
      return comment
    })
  }

  const handleSubmit = async (content: string, parentId?: string) => {
    if (!currentUserId) {
      requireAuth()
      return
    }

    if (!checkUserRateLimit(currentUserId, 'comment', 5, 60000)) {
      toast.error('Has alcanzado el límite de comentarios. Por favor espera un momento.')
      return
    }

    const validation = validateString(content, {
      maxLength: 5000,
      minLength: 1
    })

    if (!validation.valid) {
      toast.error(validation.error)
      return
    }

    setSubmitting(parentId ?? 'root')

    try {
      const { data: created, error: insertError } = await supabase.from('comments').insert({
        post_id: postId,
        user_id: currentUserId,
        content: validation.sanitized || content,
        parent_id: parentId || null,
      }).select('id').single()

      if (insertError) {
        console.error('Error creating comment:', insertError)
        toast.error(getDbErrorMessage(insertError, 'Error al crear el comentario'))
      } else {
        // Primero llega el comentario y luego se cierra el formulario: así no
        // hay un hueco sin nada entre uno y otro.
        await fetchComments()
        if (parentId) {
          setReplyTo(null)
        } else {
          setNewComment('')
        }
        setTargetId(created.id)
      }
    } catch (err) {
      console.error('Unexpected error creating comment:', err)
      toast.error('Error al crear el comentario')
    } finally {
      setSubmitting(null)
    }
  }

  const handleReplyClick = (commentId: string) => {
    setReplyTo(replyTo === commentId ? null : commentId)
  }

  const handleDeleteComment = async (commentId: string) => {
    if (!currentUserId) {
      requireAuth()
      return
    }

    setDeletingId(commentId)
    try {
      const { data, error: deleteError } = await supabase
        .from('comments')
        .update({
          is_deleted: true,
          content: '',
        })
        .eq('id', commentId)
        .select('id, is_deleted')

      if (deleteError) {
        console.error('Error deleting comment:', deleteError)
        toast.error(getDbErrorMessage(deleteError, 'Error al eliminar el comentario'))
        return
      }

      if (!data || data.length === 0) {
        toast.error('No se pudo eliminar el comentario: no tienes permisos')
        return
      }

      await fetchComments()
    } catch (err) {
      console.error('Unexpected error deleting comment:', err)
      toast.error('Error al eliminar el comentario')
    } finally {
      setDeletingId(null)
    }
  }

  const handleShowHidden = (commentId: string) => {
    // El botón pulsado desaparece: el foco pasa al comentario.
    setTimeout(() => document.getElementById(`comment-${commentId}`)?.focus({ preventScroll: true }), 0)
    setVisibleHidden(prev => new Set(prev).add(commentId))
  }

  const allComments = flattenComments(comments)
  const hideableComments = allComments.filter(isHiddenByVotes)
  const hiddenCount = hideableComments.filter(comment => !visibleHidden.has(comment.id)).length
  const commentCount = allComments.filter(comment => !comment.is_deleted).length

  const toggleShowAllHidden = () => {
    setVisibleHidden(
      hiddenCount > 0 ? new Set(hideableComments.map(comment => comment.id)) : new Set()
    )
  }

  const renderComments = (comments: Comment[], depth: number = 0): React.ReactNode[] => {
    return comments.map(comment => {
      const canBeHidden = isHiddenByVotes(comment)
      const replies = <ListMotion grow>{renderComments(comment.replies || [], depth + 1)}</ListMotion>

      const hidden = canBeHidden && !visibleHidden.has(comment.id)

      return (
        <AutoHeight key={comment.id} id={hidden ? 'oculto' : 'visible'}>
          {hidden ? (
            <HiddenComment comment={comment} depth={depth} onShow={handleShowHidden}>
              {replies}
            </HiddenComment>
          ) : (
            <CommentItem
              comment={comment}
              depth={depth}
              dimmed={canBeHidden}
              currentUserId={currentUserId}
              isAdmin={isAdmin}
              replyTo={replyTo}
              submitting={submitting}
              onReplyClick={handleReplyClick}
              onSubmitReply={handleSubmit}
              onVote={handleVote}
              onDelete={handleDeleteComment}
              deletingId={deletingId}
              userVotes={userVotes}
              votesReady={votesReady}
              voteLoading={voteLoading}
            >
              {replies}
            </CommentItem>
          )}
        </AutoHeight>
      )
    })
  }

  return (
    <section aria-label="Comentarios">
      <h2 className="text-xl font-semibold">{loaded ? plural(commentCount, 'comentario') : 'Comentarios'}</h2>

      {currentUserId ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            handleSubmit(newComment)
          }}
          className="mt-4 rounded-xl border border-input bg-card transition-colors focus-within:border-primary"
        >
          <textarea
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            aria-label="Tu comentario"
            placeholder="Escribe un comentario"
            className="block w-full resize-y bg-transparent p-4 pb-2 placeholder:text-muted-foreground focus:outline-none"
            rows={3}
            required
          />
          <ImageHostWarning content={newComment} className="px-4" />
          <div className="flex items-center justify-between gap-3 px-3 pb-3 pl-4">
            <span className="text-sm text-muted-foreground">Admite Markdown</span>
            <button type="submit" disabled={submitting !== null || !newComment.trim()} className="btn btn-primary">
              <Pending on={submitting === 'root'}>Comentar</Pending>
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted p-4">
          <p>Inicia sesión para comentar y votar.</p>
          <button onClick={requireAuth} className="btn btn-primary">
            Iniciar sesión
          </button>
        </div>
      )}

      <Collapse open={error !== null}>
        <div role="alert" className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-destructive/10 p-4 text-destructive">
          <p>{error}</p>
          <button onClick={handleRetry} disabled={retrying} className="btn btn-outline">
            <Pending on={retrying}>Reintentar</Pending>
          </button>
        </div>
      </Collapse>

      {hideableComments.length > 0 && (
        <button
          onClick={toggleShowAllHidden}
          className="mt-4 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
        >
          {hiddenCount > 0
            ? `Mostrar ${plural(hiddenCount, 'comentario oculto', 'comentarios ocultos')}`
            : 'Ocultar comentarios con votos negativos'}
        </button>
      )}

      <div className="mt-4">
        {!loaded && !error ? (
          <div aria-hidden className="space-y-5 py-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="space-y-2">
                <div className="skeleton h-5 w-40" />
                <div className="skeleton h-10" />
              </div>
            ))}
          </div>
        ) : comments.length === 0 && !error ? (
          <p className="fade-in py-6 text-muted-foreground">Nadie ha comentado todavía. Cuenta qué te parece.</p>
        ) : (
          <ListMotion grow className="fade-in">
            {renderComments(comments)}
          </ListMotion>
        )}
      </div>
    </section>
  )
}
