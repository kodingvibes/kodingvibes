'use client'

import { createClient } from '@/lib/supabase/client'
import { Pending } from '@/components/motion/Pending'
import { toast } from '@/lib/feedback'
import { Link, useRouter } from '@/i18n/navigation'
import { startNavigation } from '@/lib/motion'
import { useState, useEffect } from 'react'
import { Globe, Lock } from 'lucide-react'
import { validateString } from '@/lib/security/validation'
import { refreshPublicList } from '@/lib/revalidate'
import type { User } from '@supabase/supabase-js'

// Mismo formato que valida create_group() en la base de datos.
const SLUG_REGEX = /^[a-z0-9]+(-[a-z0-9]+)*$/

// Errores que create_group() lanza con un mensaje pensado para el usuario:
// sin permisos, dato inválido, slug repetido y límite diario.
const USER_FACING_ERROR_CODES = ['42501', '22023', '23505', '54000']

export default function CreateGroupPage() {
  const router = useRouter()
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [description, setDescription] = useState('')
  const [isPublic, setIsPublic] = useState(true)
  const [loading, setLoading] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const supabase = createClient()

  useEffect(() => {
    const checkAuth = async () => {
      const { data: { user: currentUser } } = await supabase.auth.getUser()
      if (!currentUser) {
        toast.error('Debes iniciar sesión para crear un canal')
        startNavigation()
        router.push('/')
        return
      }
      setUser(currentUser)
    }

    checkAuth()
  }, [supabase, router])

  // Auto-generate slug from name
  useEffect(() => {
    const generatedSlug = name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .substring(0, 50)
      .replace(/^-+|-+$/g, '')
    setSlug(generatedSlug)
  }, [name])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!user) {
      toast.error('Debes iniciar sesión')
      return
    }

    // Validation
    const nameValidation = validateString(name, {
      minLength: 3,
      maxLength: 50
    })

    if (!nameValidation.valid) {
      toast.error(`Error en el nombre: ${nameValidation.error}`)
      return
    }

    if (slug.length < 3 || slug.length > 50 || !SLUG_REGEX.test(slug)) {
      toast.error('El slug debe tener entre 3 y 50 caracteres, sin guiones al principio, al final ni repetidos')
      return
    }

    const descValidation = validateString(description, {
      minLength: 10,
      maxLength: 500
    })

    if (!descValidation.valid) {
      toast.error(`Error en la descripción: ${descValidation.error}`)
      return
    }

    setLoading(true)

    try {
      const { data: createdSlug, error } = await supabase.rpc('create_group', {
        p_name: name.trim(),
        p_slug: slug,
        p_description: description.trim(),
        p_is_public: isPublic,
      })

      if (error) {
        if (USER_FACING_ERROR_CODES.includes(error.code)) {
          toast.error(error.message)
          setLoading(false)
          return
        }
        throw error
      }

      window.dispatchEvent(new Event('kv:channels-changed'))
      await refreshPublicList('groups')
      // El botón sigue a la espera hasta que se abre el canal: no se puede crear dos veces.
      startNavigation()
      router.push(`/channel/${createdSlug}`)
    } catch (error) {
      console.error('Error creating channel:', error)
      toast.error('Error al crear el canal')
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen bg-background">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="font-display text-2xl font-semibold">Crear canal</h1>
        <p className="mb-6 mt-2 text-muted-foreground">
          Estará disponible al instante y tú lo administrarás. Antes, revisa que no exista{' '}
          <Link href="/channels" className="font-semibold text-primary hover:underline">
            uno sobre el mismo tema
          </Link>
          .
        </p>

        <form onSubmit={handleSubmit} className="bg-card border border-border rounded-xl p-6 space-y-6">
          <div>
            <label htmlFor="name" className="block text-sm font-medium text-foreground mb-2">
              Nombre del canal <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="ej. Inteligencia Artificial"
              className="field"
              maxLength={50}
              required
            />
            <p className="text-xs text-muted-foreground mt-1">
              Entre 3 y 50 caracteres
            </p>
          </div>

          <div>
            <label htmlFor="slug" className="block text-sm font-medium text-foreground mb-2">
              Dirección del canal <span className="text-destructive">*</span>
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                /
              </span>
              <input
                type="text"
                id="slug"
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                placeholder="inteligencia-artificial"
                className="field pl-6"
                maxLength={50}
                required
              />
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Solo letras minúsculas, números y guiones
            </p>
          </div>

          <div>
            <label htmlFor="description" className="block text-sm font-medium text-foreground mb-2">
              Descripción <span className="text-destructive">*</span>
            </label>
            <textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="¿De qué trata este canal? ¿Qué tipo de contenido se comparte aquí?"
              className="field resize-none"
              rows={4}
              maxLength={500}
              required
            />
            <p className="text-xs text-muted-foreground mt-1">
              Mínimo 10 caracteres, máximo 500
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground mb-3">
              Tipo de canal
            </label>
            <div className="grid grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => setIsPublic(true)}
                aria-pressed={isPublic}
                className={`p-4 border-2 rounded-xl text-left transition duration-150 active:scale-[0.98] ${
                  isPublic
                    ? 'border-primary bg-primary/5' 
                    : 'border-border hover:border-primary/50'
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <Globe className={`h-5 w-5 transition-colors ${isPublic ? 'text-primary' : 'text-muted-foreground'}`} />
                  <span className={`font-medium transition-colors ${isPublic ? 'text-primary' : 'text-foreground'}`}>
                    Público
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Cualquiera puede ver y unirse
                </p>
              </button>

              <button
                type="button"
                onClick={() => setIsPublic(false)}
                aria-pressed={!isPublic}
                className={`p-4 border-2 rounded-xl text-left transition duration-150 active:scale-[0.98] ${
                  !isPublic
                    ? 'border-primary bg-primary/5' 
                    : 'border-border hover:border-primary/50'
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <Lock className={`h-5 w-5 transition-colors ${!isPublic ? 'text-primary' : 'text-muted-foreground'}`} />
                  <span className={`font-medium transition-colors ${!isPublic ? 'text-primary' : 'text-foreground'}`}>
                    Privado
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Solo entran las personas que agregues
                </p>
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-border">
            <Link
              href="/channels"
              className="btn btn-outline"
            >
              Cancelar
            </Link>
            <button
              type="submit"
              disabled={loading || !name.trim() || !slug.trim() || !description.trim()}
              className="btn btn-primary"
            >
              <Pending on={loading}>Crear canal</Pending>
            </button>
          </div>
        </form>
      </div>
    </main>
  )
}
