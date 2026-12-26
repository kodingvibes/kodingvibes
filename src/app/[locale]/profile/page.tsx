'use client'

import { createClient } from '@/lib/supabase/client'
import { Dialog } from '@/components/ui/Dialog'
import { ChannelIcon } from '@/components/ui/Avatar'
import { plural } from '@/lib/format'
import { getDbErrorMessage } from '@/lib/db-errors'
import { Link, useRouter } from '@/i18n/navigation'
import { useEffect, useRef, useState, useCallback } from 'react'
import { User, Save, ArrowLeft, AtSign, AlertCircle, Users, Settings, KeyRound, Copy, Bot, Power, Check, Trash2, Upload, X, Bell, BellOff } from 'lucide-react'
import Image from 'next/image'
import { AutoHeight } from '@/components/motion/AutoHeight'
import { IconSwap } from '@/components/motion/IconSwap'
import { ListMotion } from '@/components/motion/ListMotion'
import { Pending } from '@/components/motion/Pending'
import { Collapse, Presence } from '@/components/motion/Presence'
import { SlidingIndicator } from '@/components/motion/SlidingIndicator'
import { SwapMotion } from '@/components/motion/SwapMotion'
import { toast } from '@/lib/feedback'
import { startNavigation } from '@/lib/motion'
import { validateFile } from '@/lib/security/validation'
import { compressImage } from '@/lib/utils'
import { escapeLikePattern, getPublicProfileHref } from '@/lib/profile'

export const dynamic = 'force-dynamic'

// Columnas explícitas y no '*': el email no es legible desde el navegador.
const PROFILE_COLUMNS = 'id, name, username, avatar_url, banner_url, email_notifications'

interface Group {
  id: string
  name: string
  slug: string
  description: string | null
  color: string | null
  member_count: number
  post_count: number
  created_at: string
}

interface UserApiKey {
  id: string
  name: string
  key_prefix: string
  is_active: boolean
  created_at: string
  last_used_at: string | null
  revoked_at: string | null
}

interface BotGroupRole {
  id: string
  group_id: string
  role: 'member' | 'moderator'
}

interface BotEndpointDoc {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  path: string
  description: string
  requestExample: string
  responseExample: string
}

const BOT_ENDPOINT_DOCS: BotEndpointDoc[] = [
  {
    method: 'GET',
    path: '/api/bot/posts',
    description: 'Lista posts con filtros y paginación obligatoria (max 10 por página).',
    requestExample: `Query params opcionales:
- page=1
- perPage=10 (maximo 10)
- mine=true|false
- groupId=uuid-grupo
- status=draft|published`,
    responseExample: `{
  "posts": [
    {
      "id": "uuid-post",
      "title": "Post desde mi bot",
      "is_bot_post": true,
      "bot_name": "Mi Bot",
      "status": "published"
    }
  ],
  "pagination": {
    "page": 1,
    "perPage": 10,
    "total": 42,
    "totalPages": 5,
    "hasNext": true
  }
}`,
  },
  {
    method: 'POST',
    path: '/api/bot/posts',
    description: 'Crea un post marcado como bot del usuario.',
    requestExample: `{
  "title": "Post desde mi bot",
  "content": "Hola comunidad",
  "groupId": "uuid-del-grupo",
  "tags": ["bot", "ia"],
  "status": "published"
}`,
    responseExample: `{
  "post": {
    "id": "uuid-post",
    "title": "Post desde mi bot",
    "is_bot_post": true,
    "bot_name": "Mi Bot",
    "status": "published"
  }
}`,
  },
  {
    method: 'PATCH',
    path: '/api/bot/posts/{id}',
    description: 'Edita un post propio o moderable por el bot.',
    requestExample: `{
  "title": "Titulo actualizado",
  "content": "Contenido actualizado",
  "status": "published"
}`,
    responseExample: `{
  "post": {
    "id": "uuid-post",
    "title": "Titulo actualizado",
    "updated_at": "2026-04-12T02:10:00.000Z"
  }
}`,
  },
  {
    method: 'DELETE',
    path: '/api/bot/posts/{id}',
    description: 'Soft delete de post (is_deleted=true).',
    requestExample: `Sin body.`,
    responseExample: `{
  "deleted": true,
  "id": "uuid-post"
}`,
  },
  {
    method: 'GET',
    path: '/api/bot/comments',
    description: 'Lista comentarios con filtros y paginación obligatoria (max 10 por página).',
    requestExample: `Query params opcionales:
- page=1
- perPage=10 (maximo 10)
- mine=true|false
- postId=uuid-post
- parentId=uuid-comment`,
    responseExample: `{
  "comments": [
    {
      "id": "uuid-comment",
      "post_id": "uuid-post",
      "content": "Comentario desde bot"
    }
  ],
  "pagination": {
    "page": 1,
    "perPage": 10,
    "total": 18,
    "totalPages": 2,
    "hasNext": true
  }
}`,
  },
  {
    method: 'POST',
    path: '/api/bot/comments',
    description: 'Crea comentario en un post permitido para el bot.',
    requestExample: `{
  "postId": "uuid-post",
  "content": "Comentario desde bot",
  "parentId": null
}`,
    responseExample: `{
  "comment": {
    "id": "uuid-comment",
    "post_id": "uuid-post",
    "content": "Comentario desde bot"
  }
}`,
  },
  {
    method: 'PATCH',
    path: '/api/bot/comments/{id}',
    description: 'Edita comentario propio o moderable por el bot.',
    requestExample: `{
  "content": "Comentario editado"
}`,
    responseExample: `{
  "comment": {
    "id": "uuid-comment",
    "content": "Comentario editado"
  }
}`,
  },
  {
    method: 'DELETE',
    path: '/api/bot/comments/{id}',
    description: 'Soft delete de comentario (is_deleted=true).',
    requestExample: `Sin body.`,
    responseExample: `{
  "deleted": true,
  "id": "uuid-comment"
}`,
  },
  {
    method: 'GET',
    path: '/api/bot/votes',
    description: 'Lista votos con filtros y paginación obligatoria (max 10 por página).',
    requestExample: `Query params opcionales:
- page=1
- perPage=10 (maximo 10)
- mine=true|false
- postId=uuid-post
- value=1|-1`,
    responseExample: `{
  "votes": [
    {
      "id": "uuid-vote",
      "post_id": "uuid-post",
      "value": 1
    }
  ],
  "pagination": {
    "page": 1,
    "perPage": 10,
    "total": 12,
    "totalPages": 2,
    "hasNext": true
  }
}`,
  },
  {
    method: 'POST',
    path: '/api/bot/votes',
    description: 'Crea o actualiza voto de post (1 o -1).',
    requestExample: `{
  "postId": "uuid-post",
  "value": 1
}`,
    responseExample: `{
  "vote": {
    "post_id": "uuid-post",
    "user_id": "uuid-user",
    "value": 1
  }
}`,
  },
  {
    method: 'DELETE',
    path: '/api/bot/votes',
    description: 'Elimina voto del bot en un post.',
    requestExample: `{
  "postId": "uuid-post"
}`,
    responseExample: `{
  "deleted": true
}`,
  },
  {
    method: 'GET',
    path: '/api/bot/group-roles',
    description: 'Lista roles del bot por grupo con paginación obligatoria (max 10 por página).',
    requestExample: `Query params opcionales:
- page=1
- perPage=10 (maximo 10)`,
    responseExample: `{
  "roles": [
    {
      "id": "uuid-role",
      "group_id": "uuid-grupo",
      "role": "moderator"
    }
  ],
  "pagination": {
    "page": 1,
    "perPage": 10,
    "total": 3,
    "totalPages": 1,
    "hasNext": false
  }
}`,
  },
  {
    method: 'POST',
    path: '/api/bot/group-roles',
    description: 'Asigna rol del bot en un grupo (si el usuario es dueno).',
    requestExample: `{
  "groupId": "uuid-grupo",
  "role": "moderator"
}`,
    responseExample: `{
  "role": {
    "group_id": "uuid-grupo",
    "role": "moderator"
  }
}`,
  },
]

const PHOTO_FADE_MS = 200

interface PhotoProps {
  src: string | null
  alt: string
  /** Lo que se ve debajo cuando no hay imagen. */
  children: React.ReactNode
}

/**
 * Imagen que funde al cambiar o quitarse. La anterior sigue debajo hasta que
 * carga la nueva: al guardar, la vista previa pasa a ser una URL remota y si no
 * se vería el hueco vacío. El contenedor debe ser `relative`.
 */
function Photo({ src, alt, children }: PhotoProps) {
  const [current, setCurrent] = useState(src)
  const [previous, setPrevious] = useState<string | null>(null)
  const [loaded, setLoaded] = useState<string[]>([])

  if (src !== current) {
    setPrevious(current)
    setCurrent(src)
  }

  const settled = !src || loaded.includes(src)

  useEffect(() => {
    if (!previous || !settled) return
    const timer = setTimeout(() => {
      setPrevious(null)
      setLoaded((prev) => prev.filter((item) => item === src))
    }, PHOTO_FADE_MS)
    return () => clearTimeout(timer)
  }, [previous, settled, src])

  const markLoaded = (item: string) => setLoaded((prev) => (prev.includes(item) ? prev : [...prev, item]))
  const layers = [previous, src].filter((item): item is string => Boolean(item))

  return (
    <>
      {/* Se oculta bajo la imagen cargada: puede tener transparencia. */}
      <div
        className={`flex h-full w-full items-center justify-center transition-opacity duration-200 ease-out ${
          src && settled ? 'opacity-0' : ''
        }`}
      >
        {children}
      </div>
      {layers.map((item) => (
        <Image
          key={item}
          src={item}
          alt={item === src ? alt : ''}
          fill
          onLoad={() => markLoaded(item)}
          onError={() => markLoaded(item)}
          className={`object-cover transition-opacity duration-200 ease-out ${
            src && loaded.includes(item) ? 'opacity-100' : 'opacity-0'
          }`}
        />
      ))}
    </>
  )
}

/** Dos textos en el mismo hueco: el ancho no cambia al pasar de uno a otro. */
function SwapLabel({ on, off, children }: { on: boolean; off: string; children: string }) {
  const layer = 'col-start-1 row-start-1 transition-opacity duration-150 ease-out'
  return (
    <span className="inline-grid justify-items-center">
      <span aria-hidden={on} className={`${layer} ${on ? 'opacity-0' : ''}`}>{off}</span>
      <span aria-hidden={!on} className={`${layer} ${on ? '' : 'opacity-0'}`}>{children}</span>
    </span>
  )
}

/** `onCopy` resuelve a true si se ha copiado. */
function CopyButton({ label, onCopy }: { label: string; onCopy: () => Promise<boolean> }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(timer.current), [])

  const handleClick = async () => {
    if (!(await onCopy())) return
    setCopied(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(false), 2500)
  }

  return (
    <button type="button" onClick={handleClick} className="btn btn-outline">
      <IconSwap on={copied} off={<Copy className="h-4 w-4" />}>
        <Check className="h-4 w-4" />
      </IconSwap>
      <SwapLabel on={copied} off={label}>Copiado</SwapLabel>
    </button>
  )
}

/** Mismas medidas que la página cargada, para que no salte al sustituirlo. */
function ProfileSkeleton() {
  return (
    <main className="min-h-screen bg-background" aria-busy="true">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="skeleton h-6 w-36 mb-6" />
        <div className="flex items-center gap-3 mb-6">
          <div className="skeleton h-12 w-12 !rounded-full" />
          <div className="h-[76px]">
            <div className="skeleton h-7 w-32 mt-0.5" />
            <div className="skeleton h-4 w-44 mt-2" />
            <div className="skeleton h-3 w-28 mt-2" />
          </div>
        </div>
        <div className="skeleton h-[58px] !rounded-xl mb-6" />
        <div className="bg-card border border-border rounded-xl p-6 space-y-6">
          <div>
            <div className="skeleton h-5 w-16 mb-2" />
            <div className="flex items-center gap-4">
              <div className="skeleton h-16 w-16 !rounded-full" />
              <div className="skeleton h-[38px] w-36" />
            </div>
            <div className="skeleton h-8 sm:h-4 w-full mt-2" />
          </div>
          <div>
            <div className="skeleton h-5 w-32 mb-2" />
            <div className="skeleton h-32 !rounded-xl" />
            <div className="skeleton h-[38px] w-40 mt-3" />
            <div className="skeleton h-8 sm:h-4 w-full mt-2" />
          </div>
          <div>
            <div className="skeleton h-5 w-48 mb-2" />
            <div className="skeleton h-[46px]" />
            <div className="skeleton h-4 w-3/4 mt-1" />
          </div>
          <div>
            <div className="skeleton h-5 w-36 mb-2" />
            <div className="skeleton h-[46px]" />
          </div>
          <div className="border-t border-border pt-5 flex items-start gap-3">
            <div className="flex-1">
              <div className="skeleton h-5 w-44" />
              <div className="skeleton h-8 mt-1" />
            </div>
            <div className="skeleton h-6 w-11 !rounded-full" />
          </div>
          <div className="flex justify-end gap-3 pt-4 border-t border-border">
            <div className="skeleton h-[38px] w-24" />
            <div className="skeleton h-[38px] w-44" />
          </div>
        </div>
      </div>
    </main>
  )
}

export default function ProfilePage() {
  const [username, setUsername] = useState('')
  const [savedUsername, setSavedUsername] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null)
  const [newAvatarFile, setNewAvatarFile] = useState<File | null>(null)
  const [removeAvatar, setRemoveAvatar] = useState(false)
  const [bannerUrl, setBannerUrl] = useState<string | null>(null)
  const [bannerPreview, setBannerPreview] = useState<string | null>(null)
  const [newBannerFile, setNewBannerFile] = useState<File | null>(null)
  const [removeBanner, setRemoveBanner] = useState(false)
  const [emailNotifications, setEmailNotifications] = useState(true)
  const [savingEmailPref, setSavingEmailPref] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [userId, setUserId] = useState<string | null>(null)
  const [userEmail, setUserEmail] = useState<string | null>(null)
  const [myGroups, setMyGroups] = useState<Group[]>([])
  const [apiKeys, setApiKeys] = useState<UserApiKey[]>([])
  const [botName, setBotName] = useState('')
  const [creatingApiKey, setCreatingApiKey] = useState(false)
  const [updatingApiKeyId, setUpdatingApiKeyId] = useState<string | null>(null)
  const [apiKeyPendingDelete, setApiKeyPendingDelete] = useState<UserApiKey | null>(null)
  const [newApiKeyPlain, setNewApiKeyPlain] = useState<string | null>(null)
  const [apiKeysError, setApiKeysError] = useState<string | null>(null)
  const [botGroupRoles, setBotGroupRoles] = useState<BotGroupRole[]>([])
  const [assigningGroupRole, setAssigningGroupRole] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'profile' | 'bots'>('profile')
  const router = useRouter()
  const supabase = createClient()
  const publicProfileHref = getPublicProfileHref(savedUsername, userId)

  const uploadAvatar = useCallback(async (file: File): Promise<string | null> => {
    if (!userId) return null

    const fileExt = file.name.split('.').pop() || 'webp'
    const fileName = `${Date.now()}-${Math.random().toString(36).substring(2, 10)}.${fileExt}`
    const filePath = `avatars/${userId}/${fileName}`

    const { error: uploadError } = await supabase.storage
      .from('images')
      .upload(filePath, file, { contentType: file.type || 'image/webp', upsert: true })

    if (uploadError) {
      toast.error('No se pudo subir la imagen de avatar')
      return null
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from('images').getPublicUrl(filePath)

    return publicUrl
  }, [supabase, userId])

  const uploadBanner = useCallback(async (file: File): Promise<string | null> => {
    if (!userId) return null

    const fileExt = file.name.split('.').pop() || 'webp'
    const fileName = `${Date.now()}-${Math.random().toString(36).substring(2, 10)}.${fileExt}`
    const filePath = `banners/${userId}/${fileName}`

    const { error: uploadError } = await supabase.storage
      .from('images')
      .upload(filePath, file, { contentType: file.type || 'image/webp', upsert: true })

    if (uploadError) {
      toast.error('No se pudo subir la imagen de banner')
      return null
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from('images').getPublicUrl(filePath)

    return publicUrl
  }, [supabase, userId])

  const loadApiKeys = useCallback(async () => {
    try {
      const response = await fetch('/api/user/api-keys', {
        method: 'GET',
      })

      const result = await response.json()

      if (!response.ok) {
        setApiKeysError(result?.error || 'No se pudieron cargar tus API keys')
        return
      }

      setApiKeys(result?.keys || [])
      setApiKeysError(null)
    } catch (error) {
      console.error('Error loading api keys:', error)
      setApiKeysError('No se pudieron cargar tus API keys')
    }
  }, [])

  const loadBotGroupRoles = useCallback(async (apiKeyId: string) => {
    try {
      const query = new URLSearchParams({ apiKeyId }).toString()
      const response = await fetch(`/api/user/api-keys/group-roles?${query}`)
      const result = await response.json()

      if (!response.ok) return
      setBotGroupRoles(result?.roles || [])
    } catch (error) {
      console.error('Error loading bot group roles:', error)
    }
  }, [])

  useEffect(() => {
    const loadProfile = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        
        if (!user) {
          startNavigation()
          router.push('/')
          return
        }

        setUserId(user.id)
        setUserEmail(user.email || '')

        const [
          { data, error: fetchError },
          { data: groupsData, error: groupsError },
        ] = await Promise.all([
          supabase
            .from('users')
            .select(PROFILE_COLUMNS)
            .eq('id', user.id)
            .maybeSingle(),
          // Grupos creados por el usuario
          supabase
            .from('groups')
            .select('*')
            .eq('created_by', user.id)
            .eq('is_active', true)
            .order('created_at', { ascending: false }),
          loadApiKeys(),
        ])

        if (fetchError) {
          console.error('Error loading profile:', fetchError)
          setError('Error al cargar el perfil')
        } else if (data) {
          // Perfil existe
          setUsername(data.username || '')
          setSavedUsername(data.username)
          setName(data.name || '')
          setAvatarUrl(data.avatar_url)
          setAvatarPreview(data.avatar_url)
          setNewAvatarFile(null)
          setRemoveAvatar(false)
          setBannerUrl(data.banner_url || null)
          setBannerPreview(data.banner_url || null)
          setNewBannerFile(null)
          setRemoveBanner(false)
          setEmailNotifications(data.email_notifications ?? true)
        } else {
          // El perfil lo crea un trigger al registrarse; el navegador no puede.
          setError('Tu perfil todavía no está disponible. Vuelve a iniciar sesión e inténtalo de nuevo.')
        }

        if (groupsError) {
          console.error('Error loading groups:', groupsError)
        } else if (groupsData) {
          setMyGroups(groupsData)
        }

      } catch (err) {
        console.error('Unexpected error:', err)
        setError('Error inesperado al cargar el perfil')
      } finally {
        setLoading(false)
      }
    }

    loadProfile()
  }, [router, supabase, loadApiKeys])

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault()
    setNewApiKeyPlain(null)

    const trimmedBotName = botName.trim()
    if (trimmedBotName.length < 3 || trimmedBotName.length > 80) {
      toast.error('El nombre del bot debe tener entre 3 y 80 caracteres')
      return
    }

    if (apiKeys.length > 0) {
      toast.error('Solo puedes tener 1 API key. Revoca y elimina la actual para crear otra.')
      return
    }

    setCreatingApiKey(true)
    try {
      const response = await fetch('/api/user/api-keys', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ botName: trimmedBotName }),
      })

      const result = await response.json()

      if (!response.ok) {
        toast.error(result?.error || 'No se pudo crear la API key')
        return
      }

      // Después de recargar, para que la key y la lista cambien a la vez.
      await loadApiKeys()
      setNewApiKeyPlain(result?.key?.plain || null)
      setBotName('')
      if (result?.key?.id) {
        await loadBotGroupRoles(result.key.id)
      }
    } catch (error) {
      console.error('Error creating api key:', error)
      toast.error('No se pudo crear la API key')
    } finally {
      setCreatingApiKey(false)
    }
  }

  const handleToggleApiKey = async (id: string, nextState: boolean) => {
    setUpdatingApiKeyId(id)
    try {
      const response = await fetch('/api/user/api-keys', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ id, is_active: nextState }),
      })

      const result = await response.json()

      if (!response.ok) {
        toast.error(result?.error || 'No se pudo actualizar la API key')
        return
      }

      setApiKeys((prev) => prev.map((key) => (key.id === id ? result.key : key)))
    } catch (error) {
      console.error('Error updating api key:', error)
      toast.error('No se pudo actualizar la API key')
    } finally {
      setUpdatingApiKeyId(null)
    }
  }

  const handleRequestDeleteApiKey = (key: UserApiKey) => {
    setApiKeyPendingDelete(key)
  }

  const handleDeleteApiKey = async (id: string) => {
    setUpdatingApiKeyId(id)

    try {
      const response = await fetch(`/api/user/api-keys?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      })

      const result = await response.json()

      if (!response.ok) {
        toast.error(result?.error || 'No se pudo eliminar la API key')
        return
      }

      setApiKeys((prev) => prev.filter((key) => key.id !== id))
      setBotGroupRoles([])
      setNewApiKeyPlain(null)
      setApiKeyPendingDelete(null)
    } catch (error) {
      console.error('Error deleting api key:', error)
      toast.error('No se pudo eliminar la API key')
    } finally {
      setUpdatingApiKeyId(null)
    }
  }

  const copyApiKey = async () => {
    if (!newApiKeyPlain) return false

    try {
      await navigator.clipboard.writeText(newApiKeyPlain)
      return true
    } catch (error) {
      console.error('Error copying api key:', error)
      toast.error('No se pudo copiar. Selecciona el texto y cópialo a mano.')
      return false
    }
  }

  const copyBotApiDocs = async () => {
    const translatedDescriptions: Record<string, string> = {
      'GET /api/bot/posts': 'Lists posts with optional filters and mandatory pagination (max 10 per page).',
      'POST /api/bot/posts': 'Creates a post marked as a bot post for the user.',
      'PATCH /api/bot/posts/{id}': 'Edits an owned post or a post the bot can moderate.',
      'DELETE /api/bot/posts/{id}': 'Soft deletes a post (is_deleted=true).',
      'GET /api/bot/comments': 'Lists comments with optional filters and mandatory pagination (max 10 per page).',
      'POST /api/bot/comments': 'Creates a comment on a post the bot is allowed to access.',
      'PATCH /api/bot/comments/{id}': 'Edits an owned comment or a comment the bot can moderate.',
      'DELETE /api/bot/comments/{id}': 'Soft deletes a comment (is_deleted=true).',
      'GET /api/bot/votes': 'Lists votes with optional filters and mandatory pagination (max 10 per page).',
      'POST /api/bot/votes': 'Creates or updates a post vote (1 or -1).',
      'DELETE /api/bot/votes': 'Deletes the bot vote on a post.',
      'GET /api/bot/group-roles': 'Lists bot roles per group with mandatory pagination (max 10 per page).',
      'POST /api/bot/group-roles': 'Assigns a bot role in a group (if the user is the owner).',
    }

    const toEnglishExample = (text: string): string => {
      return text
        .replaceAll('Sin body.', 'No body.')
        .replaceAll('Post desde mi bot', 'Post from my bot')
        .replaceAll('Hola comunidad', 'Hello community')
        .replaceAll('Titulo actualizado', 'Updated title')
        .replaceAll('Contenido actualizado', 'Updated content')
        .replaceAll('Comentario desde bot', 'Comment from bot')
        .replaceAll('Comentario editado', 'Edited comment')
        .replaceAll('Lista posts con filtros y paginación obligatoria (max 10 por página).', 'Lists posts with optional filters and mandatory pagination (max 10 per page).')
        .replaceAll('Lista comentarios con filtros y paginación obligatoria (max 10 por página).', 'Lists comments with optional filters and mandatory pagination (max 10 per page).')
        .replaceAll('Lista votos con filtros y paginación obligatoria (max 10 por página).', 'Lists votes with optional filters and mandatory pagination (max 10 per page).')
        .replaceAll('Lista roles del bot por grupo con paginación obligatoria (max 10 por página).', 'Lists bot roles per group with mandatory pagination (max 10 per page).')
        .replaceAll('maximo 10', 'maximum 10')
    }

    const docsText = [
      '# Bot API - KodingVibes',
      '',
      '## Context',
      '- This API lets users publish and moderate content through their bot.',
      '- All routes use the same base URL.',
      '',
      '## Base URL',
      '`https://www.kodingvibes.com`',
      '',
      '## Authentication',
      '- Send the API key in headers, using either `x-api-key: <API_KEY>` or `Authorization: Bearer <API_KEY>`.',
      '- Do not send `apiKey` in the JSON body.',
      '- Read endpoints are rate-limited and may return `429 Too Many Requests` with `Retry-After`.',
      '',
      '## Pagination Rules',
      '- All list endpoints are paginated.',
      '- Use `page` and `perPage` query params.',
      '- `perPage` maximum is 10 (values above 10 are clamped to 10).',
      '- Responses include `pagination: { page, perPage, total, totalPages, hasNext }`.',
      '',
      '### Header example',
      '```http',
      'x-api-key: kvb_xxxxx',
      'Authorization: Bearer kvb_xxxxx',
      '```',
      '',
      '## Endpoints',
      '',
      ...BOT_ENDPOINT_DOCS.flatMap((endpoint, index) => [
        `### ${index + 1}) ${endpoint.method} ${endpoint.path}`,
        '',
        `**Description**: ${translatedDescriptions[`${endpoint.method} ${endpoint.path}`] || endpoint.description}`,
        '',
        '**Request (example)**',
        '```json',
        toEnglishExample(endpoint.requestExample),
        '```',
        '',
        '**Response (example)**',
        '```json',
        toEnglishExample(endpoint.responseExample),
        '```',
        '',
      ]),
      '## Suggested prompt for another AI',
      '```text',
      'Use this documentation to generate a complete bot integration with robust error handling, retries, and input validation. Return production-ready JavaScript/TypeScript examples.',
      '```',
    ].join('\n')

    try {
      await navigator.clipboard.writeText(docsText)
      return true
    } catch (error) {
      console.error('Error copying bot docs:', error)
      toast.error('No se pudo copiar la documentación')
      return false
    }
  }

  const handleAssignBotRole = async (groupId: string, role: 'member' | 'moderator') => {
    const apiKeyId = apiKeys[0]?.id
    if (!apiKeyId) {
      toast.error('Necesitas generar una API key para configurar roles del bot')
      return
    }

    if (assigningGroupRole === groupId) return

    const previousRole = botGroupRoles.find((item) => item.group_id === groupId)
    const putRole = (next: BotGroupRole | undefined) =>
      setBotGroupRoles((prev) => {
        if (!next) return prev.filter((item) => item.group_id !== groupId)
        return prev.some((item) => item.group_id === groupId)
          ? prev.map((item) => (item.group_id === groupId ? next : item))
          : [next, ...prev]
      })

    putRole({ id: previousRole?.id ?? groupId, group_id: groupId, role })
    setAssigningGroupRole(groupId)
    try {
      const response = await fetch('/api/user/api-keys/group-roles', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          apiKeyId,
          groupId,
          role,
        }),
      })

      const result = await response.json()
      if (!response.ok) {
        putRole(previousRole)
        toast.error(result?.error || 'No se pudo asignar rol del bot en el grupo')
        return
      }

      putRole(result.role)
    } catch (error) {
      console.error('Error assigning bot role:', error)
      putRole(previousRole)
      toast.error('No se pudo asignar rol del bot en el grupo')
    } finally {
      setAssigningGroupRole((current) => (current === groupId ? null : current))
    }
  }

  const getBotRoleForGroup = (groupId: string): 'member' | 'moderator' => {
    return botGroupRoles.find((item) => item.group_id === groupId)?.role || 'member'
  }

  useEffect(() => {
    const apiKeyId = apiKeys[0]?.id
    if (apiKeyId) {
      loadBotGroupRoles(apiKeyId)
    } else {
      setBotGroupRoles([])
    }
  }, [apiKeys, loadBotGroupRoles])

  useEffect(() => {
    if (!apiKeyPendingDelete) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (updatingApiKeyId === apiKeyPendingDelete.id) return
      setApiKeyPendingDelete(null)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [apiKeyPendingDelete, updatingApiKeyId])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)

    if (!userId) return

    // Validate username format
    if (username && !/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
      toast.error('El username debe tener entre 3 y 20 caracteres, solo letras, números y guiones bajos')
      setSaving(false)
      return
    }

    if (!username && savedUsername) {
      toast.error('No puedes dejar el username vacío')
      setSaving(false)
      return
    }

    // Se guarda en minúsculas y se compara sin distinguir mayúsculas
    let finalUsername: string | null = username.toLowerCase() || null
    if (finalUsername) {
      const { data: existingUsers, error: checkError } = await supabase
        .from('users')
        .select('id')
        .ilike('username', escapeLikePattern(finalUsername))
        .neq('id', userId) // Exclude current user
        .limit(1)

      if (checkError) {
        console.error('Error checking username:', checkError)
        toast.error('Error al verificar disponibilidad del username')
        setSaving(false)
        return
      }

      if (existingUsers.length > 0) {
        // Cuentas antiguas que ya diferían solo en mayúsculas: conservan su
        // username para poder seguir editando el resto del perfil
        if (savedUsername?.toLowerCase() !== finalUsername) {
          toast.error(`El username "${finalUsername}" ya está en uso. Por favor elige otro.`)
          setSaving(false)
          return
        }
        finalUsername = savedUsername
      }
    }

    let finalAvatarUrl = removeAvatar ? null : avatarUrl
    let finalBannerUrl = removeBanner ? null : bannerUrl

    if (newAvatarFile) {
      const compressedAvatar = await compressImage(newAvatarFile, { maxSizeMB: 1, maxWidthOrHeight: 1024 })
      const uploadedAvatarUrl = await uploadAvatar(compressedAvatar)
      if (!uploadedAvatarUrl) {
        setSaving(false)
        return
      }
      finalAvatarUrl = uploadedAvatarUrl
    }

    if (newBannerFile) {
      const compressedBanner = await compressImage(newBannerFile, { maxSizeMB: 2, maxWidthOrHeight: 2200 })
      const uploadedBannerUrl = await uploadBanner(compressedBanner)
      if (!uploadedBannerUrl) {
        setSaving(false)
        return
      }
      finalBannerUrl = uploadedBannerUrl
    }

    const { error: updateError } = await supabase
      .from('users')
      .update({
        username: finalUsername,
        name: name || null,
        avatar_url: finalAvatarUrl,
        banner_url: finalBannerUrl,
        email_notifications: emailNotifications,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId)

    if (updateError) {
      if (updateError.code === '23505') {
        toast.error('Este username ya está en uso')
      } else {
        toast.error(getDbErrorMessage(updateError, 'Error al guardar los cambios'))
        console.error('Update error:', updateError)
      }
    } else {
      setUsername(finalUsername || '')
      setSavedUsername(finalUsername)
      setAvatarUrl(finalAvatarUrl)
      setAvatarPreview(finalAvatarUrl)
      setNewAvatarFile(null)
      setRemoveAvatar(false)
      setBannerUrl(finalBannerUrl)
      setBannerPreview(finalBannerUrl)
      setNewBannerFile(null)
      setRemoveBanner(false)
      toast.success('Perfil actualizado correctamente')
    }

    setSaving(false)
  }

  const handleToggleEmailPref = async (nextValue: boolean) => {
    if (!userId || savingEmailPref) return
    const previous = emailNotifications
    setEmailNotifications(nextValue)
    setSavingEmailPref(true)

    const { error: updateError } = await supabase
      .from('users')
      .update({
        email_notifications: nextValue,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId)

    if (updateError) {
      console.error('Error updating email preference:', updateError)
      setEmailNotifications(previous)
      toast.error('No se pudo actualizar la preferencia de email')
    } else {
      toast.success('Perfil actualizado correctamente')
    }

    setSavingEmailPref(false)
  }

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const validation = validateFile(file, {
      maxSizeMB: 10,
      allowedTypes: ['image/jpeg', 'image/png', 'image/gif', 'image/webp'],
    })

    if (!validation.valid) {
      toast.error(validation.error || 'Archivo no válido')
      return
    }

    setNewAvatarFile(file)
    setRemoveAvatar(false)

    const reader = new FileReader()
    reader.onloadend = () => {
      setAvatarPreview(reader.result as string)
    }
    reader.readAsDataURL(file)
  }

  const handleRemoveAvatar = () => {
    setNewAvatarFile(null)
    setAvatarPreview(null)
    setRemoveAvatar(true)
  }

  const handleBannerChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const validation = validateFile(file, {
      maxSizeMB: 25,
      allowedTypes: ['image/jpeg', 'image/png', 'image/gif', 'image/webp'],
    })

    if (!validation.valid) {
      toast.error(validation.error || 'Archivo no válido')
      return
    }

    setNewBannerFile(file)
    setRemoveBanner(false)

    const reader = new FileReader()
    reader.onloadend = () => {
      setBannerPreview(reader.result as string)
    }
    reader.readAsDataURL(file)
  }

  const handleRemoveBanner = () => {
    setNewBannerFile(null)
    setBannerPreview(null)
    setRemoveBanner(true)
  }

  if (loading) return <ProfileSkeleton />

  return (
    <main className="fade-in min-h-screen bg-background">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground mb-6 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Volver al inicio</span>
        </Link>

        <div className="flex items-center gap-3 mb-6">
          <div className="relative w-12 h-12 rounded-full overflow-hidden bg-primary flex items-center justify-center">
            <Photo src={avatarPreview} alt="Avatar">
              <User className="h-6 w-6 text-white" />
            </Photo>
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Tu perfil</h1>
            <p className="text-sm text-muted-foreground">{userEmail}</p>
            <Link href={publicProfileHref} className="text-xs text-primary hover:underline">
              Ver perfil público
            </Link>
          </div>
        </div>

        {error && (
          <div className="mb-6 bg-destructive/10 border border-destructive/30 text-destructive px-4 py-3 rounded-lg flex items-center gap-2">
            <AlertCircle className="h-5 w-5 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="bg-card border border-border rounded-xl p-2 mb-6">
          <div className="relative grid grid-cols-2 gap-2">
            <SlidingIndicator className="rounded-lg bg-primary" />
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              aria-pressed={activeTab === 'profile'}
              className={`relative px-4 py-2.5 rounded-lg text-sm font-medium transition-[color,background-color,opacity] duration-150 active:opacity-70 ${
                activeTab === 'profile'
                  ? 'indicated bg-primary text-primary-foreground'
                  : 'text-foreground hover:bg-muted'
              }`}
            >
              Perfil
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bots')}
              aria-pressed={activeTab === 'bots'}
              className={`relative px-4 py-2.5 rounded-lg text-sm font-medium transition-[color,background-color,opacity] duration-150 active:opacity-70 inline-flex items-center justify-center gap-2 ${
                activeTab === 'bots'
                  ? 'indicated bg-primary text-primary-foreground'
                  : 'text-foreground hover:bg-muted'
              }`}
            >
              <KeyRound className="h-4 w-4" />
              Bots
            </button>
          </div>
        </div>

        <SwapMotion id={activeTab} className="min-h-[60vh]">
        {activeTab === 'profile' && (
          <>
            <form onSubmit={handleSubmit} className="bg-card border border-border rounded-xl p-6 space-y-6">
              <div>
                <label className="block text-sm font-medium text-foreground mb-2">Avatar</label>
                <div className="flex items-center gap-4">
                  <div className="relative w-16 h-16 flex-shrink-0 rounded-full overflow-hidden border border-border bg-muted flex items-center justify-center">
                    <Photo src={avatarPreview} alt="Avatar">
                      <User className="h-7 w-7 text-muted-foreground" />
                    </Photo>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="btn btn-outline">
                      <Upload className="h-4 w-4" />
                      Subir imagen
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleAvatarChange}
                        className="sr-only"
                      />
                    </label>

                    <Presence>
                      {(avatarPreview || avatarUrl || newAvatarFile) && (
                        <button
                          type="button"
                          onClick={handleRemoveAvatar}
                          className="btn btn-outline fade-in"
                        >
                          <X className="h-4 w-4" />
                          Quitar
                        </button>
                      )}
                    </Presence>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground mt-2">
                  Formatos: PNG, JPG, GIF o WebP. Tamaño máximo: 10MB (se reduce a WebP); los GIF, 5MB.
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground mb-2">Banner del perfil</label>
                <div className="space-y-3">
                  <div className="relative w-full h-32 rounded-xl overflow-hidden border border-border bg-muted">
                    <Photo src={bannerPreview} alt="Banner">
                      <div className="h-full w-full bg-primary/20" />
                    </Photo>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="btn btn-outline">
                      <Upload className="h-4 w-4" />
                      <SwapLabel on={Boolean(bannerPreview || bannerUrl)} off="Subir banner">Cambiar banner</SwapLabel>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleBannerChange}
                        className="sr-only"
                      />
                    </label>

                    <Presence>
                      {(bannerPreview || bannerUrl || newBannerFile) && (
                        <button
                          type="button"
                          onClick={handleRemoveBanner}
                          className="btn btn-outline fade-in"
                        >
                          <X className="h-4 w-4" />
                          Quitar
                        </button>
                      )}
                    </Presence>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground mt-2">
                  Formatos: PNG, JPG, GIF o WebP. Tamaño máximo: 25MB (se reduce a WebP); los GIF, 5MB.
                </p>
              </div>

              <div>
                <label htmlFor="username" className="block text-sm font-medium text-foreground mb-2">
                  <div className="flex items-center gap-2">
                    <AtSign className="h-4 w-4" />
                    <span>Pseudónimo (Username)</span>
                  </div>
                </label>
                <input
                  type="text"
                  id="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value.toLowerCase())}
                  placeholder="tu_username"
                  className="field"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Entre 3 y 20 caracteres. Solo letras, números y guiones bajos.
                </p>
              </div>

              <div>
                <label htmlFor="name" className="block text-sm font-medium text-foreground mb-2">
                  Nombre completo
                </label>
                <input
                  type="text"
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Tu nombre"
                  className="field"
                />
              </div>

              <div className="border-t border-border pt-5">
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0 mt-0.5">
                    <IconSwap on={!emailNotifications} off={<Bell className="h-5 w-5 text-primary" />}>
                      <BellOff className="h-5 w-5 text-muted-foreground" />
                    </IconSwap>
                  </div>
                  <div className="flex-1 min-w-0">
                    <label htmlFor="email-notifications" className="block text-sm font-medium text-foreground">
                      Notificaciones por email
                    </label>
                    <p className="text-xs text-muted-foreground mt-1">
                      Recibe un email cuando alguien responda a tu post o comentario. Está activado por defecto.
                    </p>
                  </div>
                  <button
                    type="button"
                    id="email-notifications"
                    role="switch"
                    aria-checked={emailNotifications}
                    onClick={() => handleToggleEmailPref(!emailNotifications)}
                    aria-busy={savingEmailPref}
                    disabled={!userId}
                    className={`group relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out disabled:opacity-50 disabled:cursor-not-allowed ${
                      emailNotifications ? 'bg-primary' : 'bg-input'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition-[width,transform] duration-200 ease-out group-active:w-6 ${
                        emailNotifications ? 'translate-x-5 group-active:translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-border">
                <Link
                  href="/"
                  className="btn btn-outline"
                >
                  Cancelar
                </Link>
                <button
                  type="submit"
                  disabled={saving || !userId}
                  className="btn btn-primary"
                >
                  <Pending on={saving}>
                    <Save className="h-4 w-4" />
                    Guardar cambios
                  </Pending>
                </button>
              </div>
            </form>

            <div className="mt-6 bg-muted/50 rounded-xl p-4 text-sm text-muted-foreground">
              <p className="font-medium text-foreground mb-2">¿Cómo te verán otros usuarios?</p>
              <p>
                Tu pseudónimo (username) se mostrará en tus posts y comentarios.
                Si no tienes uno, se usará tu nombre.
              </p>
            </div>

            {myGroups.length > 0 && (
              <div className="mt-8">
                <div className="flex items-center gap-2 mb-4">
                  <Users className="h-5 w-5 text-foreground" />
                  <h2 className="text-xl font-bold text-foreground">Tus canales</h2>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {myGroups.map((group) => (
                    <div
                      key={group.id}
                      className="bg-card border border-border rounded-xl p-4 hover:border-primary/50 transition-colors"
                    >
                      <div className="flex items-start gap-3">
                        <ChannelIcon channel={group} size={48} />
                        <div className="flex-1 min-w-0">
                          <h3 className="font-semibold text-foreground truncate">
                            {group.name}
                          </h3>
                          <p className="text-sm text-muted-foreground line-clamp-2 mt-1">
                            {group.description || 'Sin descripción'}
                          </p>
                          <div className="flex items-center gap-4 text-xs text-muted-foreground mt-2">
                            <span>{plural(group.member_count, 'miembro')}</span>
                            <span>{plural(group.post_count, 'post')}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 mt-4 pt-4 border-t border-border">
                        <Link
                          href={`/channel/${group.slug}`}
                          className="btn btn-outline flex-1"
                        >
                          Ver canal
                        </Link>
                        <Link
                          href={`/channel/${group.slug}/admin`}
                          className="btn btn-primary flex-1"
                        >
                          <Settings className="h-3 w-3" />
                          Administrar
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === 'bots' && (
          <div className="mt-2">
            <div className="flex items-center gap-2 mb-4">
              <KeyRound className="h-5 w-5 text-foreground" />
              <h2 className="text-xl font-bold text-foreground">API keys para bots</h2>
            </div>

            <div className="bg-card border border-border rounded-xl p-5">
            <p className="text-sm text-muted-foreground mb-4">
              Puedes generar 1 API key para publicar desde tu bot. El post queda marcado como bot y muestra el nombre del bot.
            </p>

            <Collapse open={Boolean(apiKeysError)}>
              <div className="mb-4 bg-destructive/10 border border-destructive/30 text-destructive px-4 py-3 rounded-lg text-sm">
                {apiKeysError}
              </div>
            </Collapse>

            <Collapse open={Boolean(newApiKeyPlain)}>
              <div className="mb-4 bg-success/10 border border-success/30 text-success px-4 py-3 rounded-lg">
                <p className="text-sm font-medium mb-2">Guarda esta key ahora: solo se muestra una vez.</p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <code className="flex-1 text-xs bg-background border border-border rounded px-3 py-2 break-all">{newApiKeyPlain}</code>
                  <CopyButton label="Copiar" onCopy={copyApiKey} />
                </div>
              </div>
            </Collapse>

            <AutoHeight id={apiKeys[0]?.id ?? 'none'}>
            {apiKeys.length === 0 && (
              <form onSubmit={handleCreateApiKey} className="flex flex-col sm:flex-row gap-2 mb-5">
                <input
                  type="text"
                  value={botName}
                  onChange={(e) => setBotName(e.target.value)}
                  placeholder="Nombre del bot (ej: Bot Discord)"
                  className="field flex-1"
                  maxLength={80}
                />
                <button
                  type="submit"
                  disabled={creatingApiKey}
                  className="btn btn-primary"
                >
                  <Pending on={creatingApiKey}>Generar key</Pending>
                </button>
              </form>
            )}

            {apiKeys.length > 0 && (
              <p className="text-xs text-muted-foreground mb-4">
                Ya tienes una API key creada. Solo se permite una por usuario. Si está revocada, puedes eliminarla y luego crear otra.
              </p>
            )}

            <div className="space-y-3">
              {apiKeys.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aún no tienes API keys.</p>
              ) : (
                apiKeys.map((key) => (
                  <div
                    key={key.id}
                    className="border border-border rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-foreground">{key.name}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Prefijo: <code>{key.key_prefix}...</code>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Último uso: {key.last_used_at ? new Date(key.last_used_at).toLocaleString() : 'Nunca'}
                      </p>
                    </div>

                    {/* Ancho completo: así ListMotion ve moverse los botones al entrar o salir Eliminar. */}
                    <ListMotion className="flex items-center gap-2 sm:flex-1 sm:justify-end">
                      <span
                        key="estado"
                        className={`text-xs px-2 py-1 rounded-full transition-colors duration-200 ease-out ${
                          key.is_active
                            ? 'bg-success/10 text-success'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        <SwapLabel on={!key.is_active} off="Activa">Revocada</SwapLabel>
                      </span>

                      <button
                        key="alternar"
                        type="button"
                        onClick={() => handleToggleApiKey(key.id, !key.is_active)}
                        disabled={updatingApiKeyId === key.id}
                        className="btn btn-outline"
                      >
                        <Pending on={updatingApiKeyId === key.id && !apiKeyPendingDelete}>
                          <IconSwap on={!key.is_active} off={<Power className="h-4 w-4" />}>
                            <Bot className="h-4 w-4" />
                          </IconSwap>
                          <SwapLabel on={!key.is_active} off="Revocar">Reactivar</SwapLabel>
                        </Pending>
                      </button>

                      {!key.is_active && (
                        <button
                          key="eliminar"
                          type="button"
                          onClick={() => handleRequestDeleteApiKey(key)}
                          disabled={updatingApiKeyId === key.id}
                          className="btn btn-outline"
                        >
                          <Trash2 className="h-4 w-4" />
                          Eliminar
                        </button>
                      )}
                    </ListMotion>
                  </div>
                ))
              )}
            </div>
            </AutoHeight>

            <div className="mt-5 bg-muted/50 rounded-lg p-3 text-xs text-muted-foreground">
              URL base para bots: <code>https://www.kodingvibes.com</code>
            </div>

            <div className="mt-4 border border-border rounded-lg p-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-1">
                <h3 className="text-sm font-semibold text-foreground">Documentación de la API Bot</h3>
                <CopyButton label="Copiar todo" onCopy={copyBotApiDocs} />
              </div>
              <p className="text-xs text-muted-foreground mb-4">
                Estilo referencia: endpoint, ejemplo de request y ejemplo de respuesta.
              </p>
              <div className="mb-4 rounded-lg border border-up/30 bg-up/10 px-3 py-2 text-xs text-up">
                Autenticación obligatoria en headers: <code className="mx-1">x-api-key: kvb_xxxxx</code>
                o <code className="mx-1">Authorization: Bearer kvb_xxxxx</code>. No enviar <code className="mx-1">apiKey</code> en el body.
              </div>

              <div className="space-y-3">
                {BOT_ENDPOINT_DOCS.map((endpoint) => (
                  <details key={`${endpoint.method}-${endpoint.path}`} className="border border-border rounded-lg group" open={false}>
                    <summary className="list-none cursor-pointer px-3 py-2.5 flex items-center gap-2 flex-wrap hover:bg-muted/50 transition-colors rounded-lg">
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                          endpoint.method === 'GET'
                            ? 'bg-primary/10 text-primary'
                            : endpoint.method === 'POST'
                            ? 'bg-success/10 text-success'
                            : endpoint.method === 'PATCH'
                            ? 'bg-up/10 text-up'
                            : 'bg-destructive/10 text-destructive'
                        }`}
                      >
                        {endpoint.method}
                      </span>
                      <code className="text-xs break-all flex-1">{endpoint.path}</code>
                      <span className="inline-grid justify-items-end text-xs text-muted-foreground">
                        <span className="col-start-1 row-start-1 transition-[opacity,visibility] duration-150 group-open:invisible group-open:opacity-0">Ver</span>
                        <span className="col-start-1 row-start-1 transition-[opacity,visibility] duration-150 invisible opacity-0 group-open:visible group-open:opacity-100">Ocultar</span>
                      </span>
                    </summary>

                    <div className="px-3 pb-3">
                      <p className="text-xs text-muted-foreground mb-3">{endpoint.description}</p>

                      <div className="grid gap-3 lg:grid-cols-2">
                        <div>
                          <p className="text-xs font-medium text-foreground mb-1">Request ejemplo</p>
                          <pre className="text-xs bg-muted/60 rounded-md p-2 overflow-x-auto whitespace-pre-wrap break-words">
                            {endpoint.requestExample}
                          </pre>
                        </div>
                        <div>
                          <p className="text-xs font-medium text-foreground mb-1">Response ejemplo</p>
                          <pre className="text-xs bg-muted/60 rounded-md p-2 overflow-x-auto whitespace-pre-wrap break-words">
                            {endpoint.responseExample}
                          </pre>
                        </div>
                      </div>
                    </div>
                  </details>
                ))}
              </div>
            </div>

            {myGroups.length > 0 && (
              <div className="mt-5 border border-border rounded-lg p-4">
                <h3 className="text-sm font-semibold text-foreground mb-3">
                  Asignar rol del bot en tus canales
                </h3>
                <p className="text-xs text-muted-foreground mb-3">
                  Como dueño del canal, puedes dejar tu bot como moderador para que administre posts y comentarios del canal.
                </p>
                <div className="space-y-3">
                  {myGroups.map((group) => {
                    const selectedRole = getBotRoleForGroup(group.id)
                    return (
                      <div key={group.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border border-border rounded-lg p-3">
                        <div>
                          <p className="text-sm font-medium text-foreground">{group.name}</p>
                          <p className="text-xs text-muted-foreground">/{group.slug}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="order-last h-4 w-4 flex-shrink-0 sm:order-first">
                            <Presence>
                              {assigningGroupRole === group.id && (
                                <div className="fade-in">
                                  <div aria-hidden className="spinner text-muted-foreground" />
                                </div>
                              )}
                            </Presence>
                          </div>
                          <select
                            value={selectedRole}
                            onChange={(e) => handleAssignBotRole(group.id, e.target.value as 'member' | 'moderator')}
                            aria-busy={assigningGroupRole === group.id}
                            disabled={apiKeys.length === 0}
                            className="px-3 py-2 text-sm bg-background border border-input rounded-lg"
                          >
                            <option value="member">Miembro</option>
                            <option value="moderator">Moderador</option>
                          </select>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            <Presence>
            {apiKeyPendingDelete && (
              <Dialog
                title="¿Eliminar API key?"
                onClose={() => {
                  if (updatingApiKeyId !== apiKeyPendingDelete.id) setApiKeyPendingDelete(null)
                }}
              >
                  <p className="text-sm text-muted-foreground mb-5 mt-2">
                    Esta acción elimina de forma permanente la API key revocada{' '}
                    <span className="font-medium text-foreground">{apiKeyPendingDelete.name}</span>. Luego podrás crear una nueva.
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setApiKeyPendingDelete(null)}
                      disabled={updatingApiKeyId === apiKeyPendingDelete.id}
                      className="btn btn-outline"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteApiKey(apiKeyPendingDelete.id)}
                      disabled={updatingApiKeyId === apiKeyPendingDelete.id}
                      className="btn btn-danger"
                    >
                      <Pending on={updatingApiKeyId === apiKeyPendingDelete.id}>
                        <Trash2 className="h-4 w-4" />
                        Eliminar
                      </Pending>
                    </button>
                  </div>
              </Dialog>
            )}
            </Presence>
            </div>
          </div>
        )}
        </SwapMotion>
      </div>
    </main>
  )
}
