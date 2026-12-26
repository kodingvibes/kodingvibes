'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Lock, Search } from 'lucide-react'
import { Collapse, Presence } from '@/components/motion/Presence'
import { ChannelIcon } from '@/components/ui/Avatar'
import type { Tables } from '@/types/database'

type Group = Tables<'groups'>

interface ChannelPickerProps {
  channels: Group[]
  selectedChannelId: string | null
  onSelect: (channelId: string | null) => void
  allowAll?: boolean
  allLabel?: string
  label?: string
  required?: boolean
  disabled?: boolean
  error?: string | null
  placeholder?: string
}

export default function ChannelPicker({
  channels,
  selectedChannelId,
  onSelect,
  allowAll = false,
  allLabel = 'Todos los canales',
  label,
  required = false,
  disabled = false,
  error,
  placeholder = 'Buscar canal...',
}: ChannelPickerProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const wrapperRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const selectedChannel = channels.find((channel) => channel.id === selectedChannelId)

  const filteredChannels = useMemo(() => {
    const search = query.trim().toLowerCase()
    if (!search) return channels

    return channels.filter((channel) => {
      const name = channel.name?.toLowerCase() || ''
      const slug = channel.slug?.toLowerCase() || ''
      return name.includes(search) || slug.includes(search)
    })
  }, [channels, query])

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false)
        setQuery('')
      }
    }

    const handleClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false)
        setQuery('')
      }
    }

    if (isOpen) {
      document.addEventListener('keydown', handleEscape)
      document.addEventListener('mousedown', handleClickOutside)
    }

    return () => {
      document.removeEventListener('keydown', handleEscape)
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isOpen])

  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus()
    }
  }, [isOpen])

  return (
    <div ref={wrapperRef} className="relative">
      {label && (
        <label className="block text-sm font-medium text-foreground mb-3">
          {label} {required && <span className="text-destructive">*</span>}
        </label>
      )}

      <button
        type="button"
        onClick={() => !disabled && setIsOpen((prev) => !prev)}
        disabled={disabled}
        aria-expanded={isOpen}
        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg border text-left transition-all ${
          disabled
            ? 'border-border bg-muted cursor-not-allowed opacity-50'
            : isOpen
              ? 'border-primary bg-primary/5'
              : 'border-input bg-card hover:border-primary/50'
        }`}
      >
        {selectedChannel ? (
          <>
            <ChannelIcon channel={selectedChannel} size={32} />
            <span className="min-w-0 flex-1 truncate font-semibold">{selectedChannel.name}</span>
            {!selectedChannel.is_public && <Lock className="h-4 w-4 text-muted-foreground" aria-label="Privado" />}
          </>
        ) : (
          <span className="flex-1 text-muted-foreground">{allowAll ? allLabel : 'Selecciona un canal'}</span>
        )}

        <ChevronDown
          className={`w-5 h-5 text-muted-foreground transition-transform ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      <Collapse open={Boolean(error)}>
        <div className="pt-3">
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </p>
        </div>
      </Collapse>

      <Presence>{isOpen && (
        <div className="menu absolute z-50 mt-2 w-full overflow-hidden p-0">
          <div className="p-2 border-b border-border bg-card sticky top-0">
            <div className="relative">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={placeholder}
                aria-label="Buscar canal"
                className="field pl-9 pr-3 text-sm"
              />
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto p-2 space-y-1">
            {allowAll && (
              <button
                type="button"
                onClick={() => {
                  onSelect(null)
                  setIsOpen(false)
                  setQuery('')
                }}
                className="menu-item"
              >
                {allLabel}
                {!selectedChannelId && <Check className="ml-auto h-4 w-4 text-primary" />}
              </button>
            )}

            {filteredChannels.length === 0 ? (
              <div className="px-4 py-6 text-center text-sm text-muted-foreground">
                No se encontraron canales para &quot;{query.trim()}&quot;
              </div>
            ) : (
              filteredChannels.map((channel) => (
                <button
                  key={channel.id}
                  type="button"
                  onClick={() => {
                    onSelect(channel.id)
                    setIsOpen(false)
                    setQuery('')
                  }}
                  className="menu-item"
                >
                  <ChannelIcon channel={channel} size={28} />
                  <span className="min-w-0 truncate font-semibold">{channel.name}</span>
                  {!channel.is_public && <Lock className="h-4 w-4 text-muted-foreground" aria-label="Privado" />}
                  {selectedChannelId === channel.id && <Check className="ml-auto h-4 w-4 text-primary" />}
                </button>
              ))
            )}
          </div>
        </div>
      )}</Presence>
    </div>
  )
}
