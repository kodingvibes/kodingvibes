'use client'

import { createClient } from '@/lib/supabase/client'
import { getDbErrorMessage } from '@/lib/db-errors'
import { useEffect, useState } from 'react'
import { ArrowBigUp, ArrowBigDown } from 'lucide-react'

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

  const handleVote = async (value: number) => {
    setLoading(true)
    
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        alert('Debes iniciar sesión para votar')
        return
      }

      const isRemoving = userVote === value
      const { error } = isRemoving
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
              value: value,
            }, {
              onConflict: 'user_id,post_id'
            })

      if (error) {
        console.error('Error voting:', error)
        alert(getDbErrorMessage(error, 'No se pudo registrar tu voto'))
        return
      }

      const nextVote = isRemoving ? null : value
      setUserVote(nextVote)
      setVotes(votes + (nextVote ?? 0) - (userVote ?? 0))
    } catch (error) {
      console.error('Error voting:', error)
      alert('No se pudo registrar tu voto')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-col items-center gap-1">
      <button
        onClick={() => handleVote(1)}
        disabled={loading || !canVote}
        aria-label="Votar a favor"
        aria-pressed={userVote === 1}
        className={`p-1.5 rounded-lg transition-all ${
          userVote === 1 
            ? 'text-indigo-600 bg-indigo-100 dark:bg-indigo-900/30' 
            : 'text-muted-foreground hover:bg-muted'
        }`}
      >
        <ArrowBigUp className="h-6 w-6" />
      </button>
      
      <span className={`text-sm font-bold min-w-[2rem] text-center ${
        userVote === 1 ? 'text-indigo-600' : userVote === -1 ? 'text-rose-600' : ''
      }`}>
        {votes}
      </span>
      
      <button
        onClick={() => handleVote(-1)}
        disabled={loading || !canVote}
        aria-label="Votar en contra"
        aria-pressed={userVote === -1}
        className={`p-1.5 rounded-lg transition-all ${
          userVote === -1 
            ? 'text-rose-600 bg-rose-100 dark:bg-rose-900/30' 
            : 'text-muted-foreground hover:bg-muted'
        }`}
      >
        <ArrowBigDown className="h-6 w-6" />
      </button>
    </div>
  )
}
