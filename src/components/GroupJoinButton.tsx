'use client'

import { useState } from 'react'
import { useRouter } from '@/i18n/navigation'
import { createClient } from '@/lib/supabase/client'
import { getDbErrorMessage } from '@/lib/db-errors'
import { requireAuth, toast } from '@/lib/feedback'

interface GroupJoinButtonProps {
  groupId: string
  groupName: string
  isMember: boolean
  isDefault: boolean
  isCreator?: boolean
}

/**
 * The only interactive part of a channel card. It is isolated in its own
 * client component so the card itself (banner, name, counts, description, the
 * link to the channel) is rendered on the server and remains visible without
 * JavaScript.
 */
export default function GroupJoinButton({
  groupId,
  groupName,
  isMember,
  isDefault,
  isCreator = false,
}: GroupJoinButtonProps) {
  const [loading, setLoading] = useState(false)
  const router = useRouter()
  const supabase = createClient()

  if (isDefault || (isMember && isCreator)) return null

  const handleJoin = async () => {
    setLoading(true)

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user) {
        // El Header abre el modal de acceso sin salir de la página
        requireAuth()
        return
      }

      const { error: joinError } = await supabase
        .from('group_members')
        .insert({ group_id: groupId, user_id: user.id })

      if (joinError) {
        console.error('Error joining channel:', joinError)
        toast.error(getDbErrorMessage(joinError, 'No se pudo unir al canal'))
        return
      }

      toast.success(`Te uniste a ${groupName}`)
      router.refresh()
    } catch {
      toast.error('No se pudo completar la acción')
    } finally {
      setLoading(false)
    }
  }

  const handleLeave = async () => {
    setLoading(true)

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) return

      const { error: leaveError } = await supabase
        .from('group_members')
        .delete()
        .eq('group_id', groupId)
        .eq('user_id', user.id)

      if (leaveError) {
        console.error('Error leaving channel:', leaveError)
        toast.error(getDbErrorMessage(leaveError, 'No se pudo salir del canal'))
        return
      }

      router.refresh()
    } catch {
      toast.error('No se pudo completar la acción')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-col items-stretch">
      <button
        onClick={isMember ? handleLeave : handleJoin}
        disabled={loading}
        className={
          isMember
            ? 'btn btn-outline'
            : 'btn btn-primary'
        }
      >
        {isMember ? 'Salir' : 'Unirse'}
      </button>
      <span className="sr-only">{groupName}</span>
    </div>
  )
}
