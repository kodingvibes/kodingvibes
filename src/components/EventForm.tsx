'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Pending } from '@/components/motion/Pending'
import { SwapMotion } from '@/components/motion/SwapMotion'
import { Dialog } from '@/components/ui/Dialog'
import { getDbErrorMessage } from '@/lib/db-errors'
import { toast } from '@/lib/feedback'
import { validateURL } from '@/lib/security/validation'
import { MapPin, Video, Users } from 'lucide-react'

interface EventFormProps {
  groupId: string
  groupSlug: string
  userId: string
  onClose: () => void
  onSuccess?: () => void
}

export default function EventForm({ groupId, userId, onClose, onSuccess }: EventFormProps) {
  const supabase = createClient()
  const [loading, setLoading] = useState(false)

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    event_type: 'online' as 'online' | 'irl',
    start_date: '',
    start_time: '',
    end_date: '',
    end_time: '',
    location: '',
    meeting_link: '',
    max_attendees: '',
    is_public: true,
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)

    try {
      // Validaciones
      if (!formData.title.trim()) {
        throw new Error('El título es requerido')
      }
      if (!formData.start_date || !formData.start_time) {
        throw new Error('La fecha y hora de inicio son requeridas')
      }

      // Construir fechas
      const startDateTime = new Date(`${formData.start_date}T${formData.start_time}`)
      let endDateTime = null
      if (formData.end_date && formData.end_time) {
        endDateTime = new Date(`${formData.end_date}T${formData.end_time}`)
      }

      // Validar que end_date sea después de start_date
      if (endDateTime && endDateTime <= startDateTime) {
        throw new Error('La fecha de fin debe ser después de la fecha de inicio')
      }

      const meetingLink = formData.event_type === 'online' ? formData.meeting_link.trim() : ''
      if (meetingLink) {
        const linkValidation = validateURL(meetingLink)
        if (!linkValidation.valid) {
          throw new Error(`Link de la reunión: ${linkValidation.error}`)
        }
      }

      const { error: insertError } = await supabase
        .from('events')
        .insert({
          group_id: groupId,
          created_by: userId,
          title: formData.title.trim(),
          description: formData.description.trim() || null,
          event_type: formData.event_type,
          start_date: startDateTime.toISOString(),
          end_date: endDateTime?.toISOString() || null,
          location: formData.event_type === 'irl' ? formData.location.trim() || null : null,
          meeting_link: meetingLink || null,
          max_attendees: formData.max_attendees ? parseInt(formData.max_attendees) : null,
          is_public: formData.is_public,
        })

      if (insertError) {
        console.error('Error creating event:', insertError)
        throw new Error(getDbErrorMessage(insertError, 'Error al crear el evento'))
      }

      toast.success('Evento creado')
      onSuccess?.()
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al crear el evento')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog title="Crear evento" size="lg" dismissible={false} onClose={onClose}>
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Título */}
          <div>
            <label htmlFor="event-title" className="block text-sm font-medium mb-1.5">
              Título del evento *
            </label>
            <input
              type="text"
              id="event-title"
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              placeholder="Ej: Workshop de Prompt Engineering"
              className="field"
              required
            />
          </div>

          {/* Descripción */}
          <div>
            <label htmlFor="event-description" className="block text-sm font-medium mb-1.5">
              Descripción
            </label>
            <textarea
              id="event-description"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Describe el evento, agenda, requisitos..."
              rows={3}
              className="field resize-none"
            />
          </div>

          {/* Tipo de evento */}
          <div>
            <p id="event-type-label" className="block text-sm font-medium mb-1.5">
              Tipo de evento *
            </p>
            <div role="group" aria-labelledby="event-type-label" className="flex gap-2">
              <button
                type="button"
                onClick={() => setFormData({ ...formData, event_type: 'online' })}
                aria-pressed={formData.event_type === 'online'}
                className={`flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg border transition duration-150 active:scale-[0.98] ${
                  formData.event_type === 'online'
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-muted border-border hover:bg-muted/80'
                }`}
              >
                <Video className="h-4 w-4" />
                Online
              </button>
              <button
                type="button"
                onClick={() => setFormData({ ...formData, event_type: 'irl' })}
                aria-pressed={formData.event_type === 'irl'}
                className={`flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg border transition duration-150 active:scale-[0.98] ${
                  formData.event_type === 'irl'
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-muted border-border hover:bg-muted/80'
                }`}
              >
                <MapPin className="h-4 w-4" />
                Presencial
              </button>
            </div>
          </div>

          {/* Fechas */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="event-start_date" className="block text-sm font-medium mb-1.5">
                Fecha de inicio *
              </label>
              <input
                type="date"
                id="event-start_date"
                value={formData.start_date}
                onChange={(e) => setFormData({ ...formData, start_date: e.target.value })}
                className="field"
                required
              />
            </div>
            <div>
              <label htmlFor="event-start_time" className="block text-sm font-medium mb-1.5">
                Hora de inicio *
              </label>
              <input
                type="time"
                id="event-start_time"
                value={formData.start_time}
                onChange={(e) => setFormData({ ...formData, start_time: e.target.value })}
                className="field"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="event-end_date" className="block text-sm font-medium mb-1.5">
                Fecha de fin (opcional)
              </label>
              <input
                type="date"
                id="event-end_date"
                value={formData.end_date}
                onChange={(e) => setFormData({ ...formData, end_date: e.target.value })}
                className="field"
              />
            </div>
            <div>
              <label htmlFor="event-end_time" className="block text-sm font-medium mb-1.5">
                Hora de fin (opcional)
              </label>
              <input
                type="time"
                id="event-end_time"
                value={formData.end_time}
                onChange={(e) => setFormData({ ...formData, end_time: e.target.value })}
                className="field"
              />
            </div>
          </div>

          {/* Campos específicos por tipo */}
          <SwapMotion id={formData.event_type}>
          {formData.event_type === 'online' ? (
            <div>
              <label htmlFor="event-meeting_link" className="block text-sm font-medium mb-1.5">
                Link de la reunión (Zoom, Meet, etc.)
              </label>
              <input
                type="url"
                id="event-meeting_link"
                value={formData.meeting_link}
                onChange={(e) => setFormData({ ...formData, meeting_link: e.target.value })}
                placeholder="https://zoom.us/j/..."
                className="field"
              />
            </div>
          ) : (
            <div>
              <label htmlFor="event-location" className="block text-sm font-medium mb-1.5">
                Ubicación
              </label>
              <input
                type="text"
                id="event-location"
                value={formData.location}
                onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                placeholder="Dirección o lugar del evento"
                className="field"
              />
            </div>
          )}
          </SwapMotion>

          {/* Máximo de asistentes */}
          <div>
            <label htmlFor="event-max_attendees" className="block text-sm font-medium mb-1.5 flex items-center gap-2">
              <Users className="h-4 w-4" />
              Máximo de asistentes (opcional)
            </label>
            <input
              type="number"
              min="1"
              id="event-max_attendees"
              value={formData.max_attendees}
              onChange={(e) => setFormData({ ...formData, max_attendees: e.target.value })}
              placeholder="Sin límite"
              className="field"
            />
          </div>

          {/* Visibilidad */}
          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              id="event-is_public"
              checked={formData.is_public}
              onChange={(e) => setFormData({ ...formData, is_public: e.target.checked })}
              className="h-4 w-4 rounded border-border text-primary focus:ring-primary"
            />
            <label htmlFor="event-is_public" className="text-sm">
              Evento público (visible para no miembros)
            </label>
          </div>

          {/* Botones */}
          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="btn btn-outline flex-1"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary flex-1"
            >
              <Pending on={loading}>Crear evento</Pending>
            </button>
          </div>
        </form>
    </Dialog>
  )
}
