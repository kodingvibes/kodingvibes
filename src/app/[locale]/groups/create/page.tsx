'use client'

import { createClient } from '@/lib/supabase/client'
import { Link, useRouter } from '@/i18n/navigation'
import { useState, useEffect } from 'react'
import { ArrowLeft, Hash, Globe, Lock, Loader2, Info } from 'lucide-react'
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
        alert('Debes iniciar sesión para crear un canal')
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
      alert('Debes iniciar sesión')
      return
    }

    // Validation
    const nameValidation = validateString(name, {
      minLength: 3,
      maxLength: 50
    })

    if (!nameValidation.valid) {
      alert(`Error en el nombre: ${nameValidation.error}`)
      return
    }

    if (slug.length < 3 || slug.length > 50 || !SLUG_REGEX.test(slug)) {
      alert('El slug debe tener entre 3 y 50 caracteres, sin guiones al principio, al final ni repetidos')
      return
    }

    const descValidation = validateString(description, {
      minLength: 10,
      maxLength: 500
    })

    if (!descValidation.valid) {
      alert(`Error en la descripción: ${descValidation.error}`)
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
          alert(error.message)
          return
        }
        throw error
      }

      window.dispatchEvent(new Event('kv:channels-changed'))
      await refreshPublicList('groups')
      router.push(`/channel/${createdSlug}`)
    } catch (error) {
      console.error('Error creating channel:', error)
      alert('Error al crear el canal')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen bg-background">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Link 
          href="/channels" 
          className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground mb-6"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver a canales
        </Link>

        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 bg-primary/10 rounded-xl flex items-center justify-center">
            <Hash className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Crear canal</h1>
            <p className="text-muted-foreground">Crea un espacio para tu comunidad</p>
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl p-6 mb-6">
          <div className="flex items-start gap-3 text-sm text-muted-foreground mb-6">
            <Info className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
            <p>
              Tu canal estará disponible al instante y serás su administrador.
              Antes de crearlo, revisa que no exista ya uno sobre el mismo tema.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="bg-card border border-border rounded-xl p-6 shadow-sm space-y-6">
          <div>
            <label htmlFor="name" className="block text-sm font-medium text-foreground mb-2">
              Nombre del canal <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="ej. Inteligencia Artificial"
              className="w-full p-3 bg-background border border-input rounded-lg focus:ring-2 focus:ring-ring focus:border-transparent transition-all"
              maxLength={50}
              required
            />
            <p className="text-xs text-muted-foreground mt-1">
              Entre 3 y 50 caracteres
            </p>
          </div>

          <div>
            <label htmlFor="slug" className="block text-sm font-medium text-foreground mb-2">
              Slug (URL) <span className="text-red-500">*</span>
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
                className="w-full p-3 pl-6 bg-background border border-input rounded-lg focus:ring-2 focus:ring-ring focus:border-transparent transition-all"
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
              Descripción <span className="text-red-500">*</span>
            </label>
            <textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="¿De qué trata este canal? ¿Qué tipo de contenido se comparte aquí?"
              className="w-full p-3 bg-background border border-input rounded-lg focus:ring-2 focus:ring-ring focus:border-transparent transition-all resize-none"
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
                className={`p-4 border-2 rounded-xl text-left transition-all ${
                  isPublic 
                    ? 'border-primary bg-primary/5' 
                    : 'border-border hover:border-primary/50'
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <Globe className={`h-5 w-5 ${isPublic ? 'text-primary' : 'text-muted-foreground'}`} />
                  <span className={`font-medium ${isPublic ? 'text-primary' : 'text-foreground'}`}>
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
                className={`p-4 border-2 rounded-xl text-left transition-all ${
                  !isPublic 
                    ? 'border-primary bg-primary/5' 
                    : 'border-border hover:border-primary/50'
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <Lock className={`h-5 w-5 ${!isPublic ? 'text-primary' : 'text-muted-foreground'}`} />
                  <span className={`font-medium ${!isPublic ? 'text-primary' : 'text-foreground'}`}>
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
              className="px-6 py-2.5 border border-border rounded-full text-foreground hover:bg-muted font-medium transition-colors"
            >
              Cancelar
            </Link>
            <button
              type="submit"
              disabled={loading || !name.trim() || !slug.trim() || !description.trim()}
              className="px-6 py-2.5 bg-primary text-primary-foreground rounded-full font-medium hover:opacity-90 disabled:opacity-50 transition-opacity flex items-center gap-2"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {loading ? 'Creando...' : 'Crear canal'}
            </button>
          </div>
        </form>
      </div>
    </main>
  )
}
