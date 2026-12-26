'use client'

import { createClient } from '@/lib/supabase/client'
import { getDbErrorMessage } from '@/lib/db-errors'
import { useEffect, useState } from 'react'
import { requireAuth, toast } from '@/lib/feedback'
import VoteControl from './VoteControl'

interface VoteButtonsProps {
  postId: string
  initialVotes: number
  /**
   * The viewer's current vote (null if there is none). When it is not passed,
   * the component looks it up by itself.
   */
  initialUserVote?: number | null
  /** false while the parent is still loading `initialUserVote`. */
  ready?: boolean
}

export default function VoteButtons({
  postId,
  initialVotes,
  initialUserVote,
  ready = true,
}: VoteButtonsProps) {
  const isControlled = initialUserVote !== undefined
  const [votes, setVotes] = useState(initialVotes)
  const [userVote, setUserVote] = useState<number | null>(initialUserVote ?? null)
  const [ownVoteLoaded, setOwnVoteLoaded] = useState(false)
  const [loading, setLoading] = useState(false)
  const supabase = createClient()

  // Voting before the current vote is known would count it twice.
  const canVote = isControlled ? ready : ownVoteLoaded

  useEffect(() => {
    if (initialUserVote !== undefined) setUserVote(initialUserVote)
  }, [initialUserVote])

  useEffect(() => {
    if (isControlled) return

    let cancelled = false

    const getUserVote = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session) return

        const { data } = await supabase
          .from('votes')
          .select('value')
          .eq('post_id', postId)
          .eq('user_id', session.user.id)
          .maybeSingle()

        if (data && !cancelled) {
          setUserVote(data.value)
        }
      } finally {
        if (!cancelled) setOwnVoteLoaded(true)
      }
    }
    getUserVote()

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postId, isControlled])

  const handleVote = async (value: 1 | -1) => {
    if (loading) return
    setLoading(true)

    // Se pinta antes de que responda el servidor y se deshace si falla.
    const previous = { votes, userVote }
    const nextVote = userVote === value ? null : value
    setUserVote(nextVote)
    setVotes(votes + (nextVote ?? 0) - (userVote ?? 0))

    const undo = (message?: string) => {
      setUserVote(previous.userVote)
      setVotes(previous.votes)
      toast.error(message)
    }

    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        undo()
        requireAuth()
        return
      }

      const { error } = nextVote === null
        ? await supabase
            .from('votes')
            .delete()
            .eq('post_id', postId)
            .eq('user_id', session.user.id)
        : await supabase
            .from('votes')
            .upsert({
              post_id: postId,
              user_id: session.user.id,
              value,
            }, {
              onConflict: 'user_id,post_id'
            })

      if (error) {
        console.error('Error voting:', error)
        undo(getDbErrorMessage(error, 'No se pudo registrar tu voto'))
      }
    } catch (error) {
      console.error('Error voting:', error)
      undo('No se pudo registrar tu voto')
    } finally {
      setLoading(false)
    }
  }

  return <VoteControl votes={votes} userVote={userVote} onVote={handleVote} disabled={!canVote} />
}
