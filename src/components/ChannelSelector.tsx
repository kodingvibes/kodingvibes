'use client'

import { Link } from '@/i18n/navigation'
import ChannelPicker from '@/components/ChannelPicker'
import type { Tables } from '@/types/database'

type Group = Tables<'groups'>

interface ChannelSelectorProps {
  groups: Group[]
  selectedGroupId: string | null
  onSelect: (groupId: string) => void
  disabled?: boolean
  error?: string | null
}

export default function ChannelSelector({
  groups,
  selectedGroupId,
  onSelect,
  disabled = false,
  error,
}: ChannelSelectorProps) {
  if (groups.length === 0) {
    return (
      <div className="mb-5 p-4 bg-up/10 border border-up/30 rounded-lg">
        <p className="text-sm text-up">
          No tienes acceso a ningún canal.{' '}
          <Link href="/channels" className="underline ml-1">
            Explora los canales disponibles
          </Link>
        </p>
      </div>
    )
  }

  return (
    <div className="mb-5">
      <ChannelPicker
        channels={groups}
        selectedChannelId={selectedGroupId}
        onSelect={(channelId) => {
          if (channelId) onSelect(channelId)
        }}
        label="Canal"
        required
        disabled={disabled}
        error={error}
        allowAll={false}
      />
    </div>
  )
}
