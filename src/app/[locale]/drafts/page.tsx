'use client'

import { createClient } from '@/lib/supabase/client'
import { FadeImage } from '@/components/motion/FadeImage'
import { ListMotion } from '@/components/motion/ListMotion'
import { Pending } from '@/components/motion/Pending'
import { getDbErrorMessage } from '@/lib/db-errors'
import { confirmAction, toast } from '@/lib/feedback'
import { refreshPublicList } from '@/lib/revalidate'
import { Link, useRouter } from '@/i18n/navigation'
import { startNavigation } from '@/lib/motion'
import { useEffect, useState } from 'react'
import { useLocale } from 'next-intl'
import { Trash2 } from 'lucide-react'
import { ChannelIcon } from '@/components/ui/Avatar'
import { stripMarkdown, timeAgo } from '@/lib/format'
import type { Tables } from '@/types/database'

export const dynamic = 'force-dynamic'

type Post = Tables<'posts'> & {
  users: { name: string | null; username: string | null } | null
  groups: { name: string; slug: string; color: string } | null
}

export default function DraftsPage() {
  const router = useRouter()
  const locale = useLocale()
  const [drafts, setDrafts] = useState<Post[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<Record<string, 'publish' | 'delete' | undefined>>({})
  const supabase = createClient()

  useEffect(() => {
    const fetchDrafts = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      
      if (!user) {
        // Carga completa: el Header solo lee auth_required al montarse
        window.location.assign(`/${locale}?auth_required=1&next=/${locale}/drafts`)
        return
      }

      const { data: draftsData, error: draftsError } = await supabase
        .from('posts')
        .select(`
          *,
          users:user_id (name, username),
          groups:group_id (name, slug, color)
        `)
        .eq('user_id', user.id)
        .eq('status', 'draft')
        .eq('is_deleted', false)
        .order('created_at', { ascending: false })

      if (draftsError) {
        console.error('Error fetching drafts:', draftsError)
        setError('No se pudieron cargar tus borradores')
      }
      setDrafts(draftsData || [])
      setLoading(false)
    }

    fetchDrafts()
  }, [supabase, locale])

  const handlePublish = async (postId: string) => {
    setPending((prev) => ({ ...prev, [postId]: 'publish' }))
    const { data, error: publishError } = await supabase
      .from('posts')
      .update({ status: 'published' })
      .eq('id', postId)
      .select('id')

    // Un UPDATE bloqueado por RLS no da error: devuelve 0 filas
    if (publishError || !data?.length) {
      console.error('Error publishing draft:', publishError)
      setPending((prev) => ({ ...prev, [postId]: undefined }))
      toast.error(getDbErrorMessage(publishError, 'No se pudo publicar el borrador'))
      return
    }

    // El borrador sigue en la lista, a la espera, hasta que se abre el post.
    await refreshPublicList('posts')
    startNavigation()
    router.push(`/post/${postId}`)
  }

  const handleDelete = async (postId: string) => {
    if (!(await confirmAction('¿Eliminar este borrador?'))) return

    setPending((prev) => ({ ...prev, [postId]: 'delete' }))
    const { data, error: deleteError } = await supabase
      .from('posts')
      .update({ is_deleted: true, deleted_at: new Date().toISOString() })
      .eq('id', postId)
      .select('id')

    if (deleteError || !data?.length) {
      console.error('Error deleting draft:', deleteError)
      setPending((prev) => ({ ...prev, [postId]: undefined }))
      toast.error(getDbErrorMessage(deleteError, 'No se pudo eliminar el borrador'))
      return
    }

    setDrafts(prev => prev.filter(d => d.id !== postId))
    toast.success('Borrador eliminado')
  }

  return (
    <main className="mx-auto max-w-2xl px-4 pb-32 pt-8 sm:px-6 sm:pb-16">
      <h1 className="font-display border-b border-border pb-4 text-2xl font-semibold">Borradores</h1>

      {error && (
        <p role="alert" className="fade-in mt-4 rounded-xl bg-destructive/10 p-4 text-destructive">
          {error}
        </p>
      )}

      {loading ? (
        <div aria-hidden>
          {[1, 2].map((row) => (
            <div key={row} className="border-b border-border py-5">
              <div className="flex gap-4">
                <div className="min-w-0 flex-1">
                  <div className="skeleton h-5 w-40" />
                  <div className="skeleton mt-1.5 h-6 w-3/4" />
                  <div className="skeleton mt-1 h-12" />
                </div>
                <div className="skeleton h-20 w-28 flex-shrink-0" />
              </div>
              <div className="mt-4 flex h-10 items-center gap-2">
                <div className="skeleton h-9 w-24" />
                <div className="skeleton h-9 w-20" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <ListMotion as="ul" className="fade-in">
          {drafts.length === 0 && !error && (
            <li key="empty" className="py-16">
              <h2 className="text-lg font-semibold">No tienes borradores</h2>
              <p className="mt-1 text-muted-foreground">Guarda un post a medias y termínalo cuando quieras.</p>
              <Link href="/submit" className="btn btn-primary mt-4">
                Escribir un post
              </Link>
            </li>
          )}
          {drafts.map((draft) => {
            const text = stripMarkdown(draft.content ?? '')
            const action = pending[draft.id]
            return (
              <li
                key={draft.id}
                className={`border-b border-border py-5 transition-opacity duration-150 ${
                  action === 'delete' ? 'opacity-50' : ''
                }`}
              >
                <div className="flex gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-sm text-muted-foreground">
                      {draft.groups && (
                        <>
                          <ChannelIcon channel={draft.groups} size={20} />
                          <span className="truncate font-semibold text-foreground">{draft.groups.name}</span>
                        </>
                      )}
                      <span className="flex-shrink-0">{timeAgo(draft.created_at)}</span>
                    </p>
                    <h2 className="mt-1.5 text-lg font-semibold leading-snug">{draft.title}</h2>
                    {text && <p className="mt-1 line-clamp-2 text-muted-foreground">{text}</p>}
                  </div>
                  {draft.image_url && (
                    <div className="h-20 w-28 flex-shrink-0 overflow-hidden rounded-lg bg-muted">
                      <FadeImage
                        src={draft.image_url}
                        alt=""
                        width={112}
                        height={80}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  )}
                </div>
                <div className="mt-4 flex items-center gap-2">
                  <button
                    onClick={() => handlePublish(draft.id)}
                    disabled={Boolean(action)}
                    className="btn btn-primary"
                  >
                    <Pending on={action === 'publish'}>Publicar</Pending>
                  </button>
                  <Link
                    href={`/post/${draft.id}/edit`}
                    aria-disabled={action ? true : undefined}
                    tabIndex={action ? -1 : undefined}
                    className={`btn btn-outline ${action ? 'pointer-events-none opacity-50' : ''}`}
                  >
                    Editar
                  </Link>
                  <button
                    onClick={() => handleDelete(draft.id)}
                    disabled={Boolean(action)}
                    className="icon-btn ml-auto"
                    aria-label={`Eliminar el borrador «${draft.title}»`}
                    title="Eliminar"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            )
          })}
        </ListMotion>
      )}
    </main>
  )
}
