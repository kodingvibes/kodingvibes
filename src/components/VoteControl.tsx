'use client'

import { useState } from 'react'
import { ArrowBigDown, ArrowBigUp } from 'lucide-react'

interface VoteControlProps {
  votes: number
  userVote: number | null
  onVote: (value: 1 | -1) => void
  disabled?: boolean
  size?: 'sm' | 'md'
}

/** El número gira en la dirección del cambio, para que se vea qué hizo el voto. */
export default function VoteControl({ votes, userVote, onVote, disabled = false, size = 'md' }: VoteControlProps) {
  const [shown, setShown] = useState({ votes, direction: 0 })
  if (shown.votes !== votes) {
    setShown({ votes, direction: votes > shown.votes ? 1 : -1 })
  }

  const button = size === 'sm' ? 'h-8 w-8' : 'h-10 w-10'
  const icon = size === 'sm' ? 'h-[18px] w-[18px]' : 'h-[22px] w-[22px]'
  const roll = shown.direction === 0 ? '' : shown.direction > 0 ? 'roll-up' : 'roll-down'
  const tone = userVote === 1 ? 'text-up' : userVote === -1 ? 'text-down' : 'text-foreground'

  return (
    <div className="relative inline-flex items-center rounded-lg bg-muted">
      <button
        type="button"
        onClick={() => onVote(1)}
        disabled={disabled}
        aria-label="Votar a favor"
        aria-pressed={userVote === 1}
        className={`${button} inline-flex items-center justify-center rounded-lg transition-colors hover:bg-up/15 hover:text-up ${
          userVote === 1 ? 'text-up' : 'text-muted-foreground'
        }`}
      >
        <ArrowBigUp className={`${icon} ${userVote === 1 ? 'vote-pop fill-current' : ''}`} />
      </button>
      <span
        aria-label={`${votes} votos`}
        className={`min-w-[1.5rem] overflow-hidden text-center text-sm font-bold tabular-nums ${tone}`}
      >
        <span key={votes} className={`inline-block ${roll}`}>
          {votes}
        </span>
      </span>
      <button
        type="button"
        onClick={() => onVote(-1)}
        disabled={disabled}
        aria-label="Votar en contra"
        aria-pressed={userVote === -1}
        className={`${button} inline-flex items-center justify-center rounded-lg transition-colors hover:bg-down/15 hover:text-down ${
          userVote === -1 ? 'text-down' : 'text-muted-foreground'
        }`}
      >
        <ArrowBigDown className={`${icon} ${userVote === -1 ? 'vote-pop fill-current' : ''}`} />
      </button>
    </div>
  )
}
