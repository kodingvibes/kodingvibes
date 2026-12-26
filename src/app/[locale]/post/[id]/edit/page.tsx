'use client'

import { createClient } from '@/lib/supabase/client'
import { Dialog } from '@/components/ui/Dialog'
import { getDbErrorMessage } from '@/lib/db-errors'
import { toast } from '@/lib/feedback'
import { startNavigation } from '@/lib/motion'
import { refreshPublicList } from '@/lib/revalidate'
import { useParams } from 'next/navigation'
import { Link, useRouter } from '@/i18n/navigation'
import { useState, useEffect, useCallback } from 'react'
import { ArrowLeft, Save, Clock, Eye, Code, AlertCircle, Trash2, ImageIcon, X, Youtube, Link as LinkIcon, HelpCircle } from 'lucide-react'
import { AutoHeight } from '@/components/motion/AutoHeight'
import { FadeImage } from '@/components/motion/FadeImage'
import { Pending } from '@/components/motion/Pending'
import { Collapse, Presence } from '@/components/motion/Presence'
import { SlidingIndicator } from '@/components/motion/SlidingIndicator'
import { SwapMotion } from '@/components/motion/SwapMotion'
import MarkdownContent, { preloadCodeBlock } from '@/components/MarkdownContent'
import ImageHostWarning from '@/components/ImageHostWarning'
import TagInput from '@/components/TagInput'
import { validateFile } from '@/lib/security/validation'
import { compressImage } from '@/lib/utils'
import { getYouTubeEmbedUrlFromThumbnail, getYouTubeThumbnailUrl, normalizeYouTubeUrl } from '@/lib/youtube'
import type { Tables } from '@/types/database'

type Post = Tables<'posts'>
type GroupTag = Tables<'group_tags'>

const EDIT_WINDOW_MINUTES = 15

// Los Error propios ya traen un mensaje para el usuario; los de la base de
// datos llevan `code` y solo se muestran si vienen de nuestras funciones.
const getErrorMessage = (error: unknown, fallback: string): string =>
  error instanceof Error && !('code' in error) ? error.message : getDbErrorMessage(error, fallback)

// Forma comparable de la URL: una no reconocida se conserva para poder avisar
const getVideoKey = (url: string): string => normalizeYouTubeUrl(url) ?? url.trim()

export default function EditPostPage() {
  const params = useParams()
  const router = useRouter()
  const supabase = createClient()
  const postId = params.id as string

  const [post, setPost] = useState<Post | null>(null)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [image, setImage] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [preparingImage, setPreparingImage] = useState(false)
  const [existingImageUrl, setExistingImageUrl] = useState<string | null>(null)
  const [groupTags, setGroupTags] = useState<GroupTag[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [showPreview, setShowPreview] = useState(false)
  const [showMarkdownHelp, setShowMarkdownHelp] = useState(false)
  const [editMode, setEditMode] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [timeRemaining, setTimeRemaining] = useState<number>(0)
  const [isAuthorized, setIsAuthorized] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [deleting, setDeleting] = useState(false)

  // YouTube state
  const [youtubeUrl, setYoutubeUrl] = useState('')
  const [youtubeThumbnail, setYoutubeThumbnail] = useState<string | null>(null)

  // Los borradores y los admins no tienen límite de tiempo
  const hasTimeLimit = !isAdmin && post?.status === 'published'

  const checkEditWindow = useCallback((createdAt: string): number => {
    const created = new Date(createdAt).getTime()
    const now = Date.now()
    const editWindowEnd = created + EDIT_WINDOW_MINUTES * 60 * 1000
    const remaining = Math.max(0, editWindowEnd - now)
    return Math.floor(remaining / 1000)
  }, [])

  const formatTimeRemaining = (seconds: number): string => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  // Función para detectar si hay cambios
  const hasChanges = (): boolean => {
    if (!post) return false
    
    // Comparar título
    if (title !== post.title) return true
    
    // Comparar contenido
    if (content !== (post.content || '')) return true
    
    // Comparar tags (ordenados para comparación correcta)
    const currentTags = [...tags].sort()
    const originalTags = [...(post.tags || [])].sort()
    if (JSON.stringify(currentTags) !== JSON.stringify(originalTags)) return true
    
    // Comparar si hay nueva imagen
    if (image !== null) return true
    
    // Comparar si se eliminó la imagen
    if (existingImageUrl !== (post.image_url || null)) return true

    // Comparar el video
    if (getVideoKey(youtubeUrl) !== getVideoKey(post.video_url || '')) return true
    
    return false
  }

  useEffect(() => {
    const fetchPost = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        
        if (!user) {
          startNavigation()
          router.push(`/post/${postId}`)
          return
        }

        const [{ data: userData }, { data: postData, error: postError }] = await Promise.all([
          supabase
            .from('users')
            .select('is_admin')
            .eq('id', user.id)
            .single(),
          supabase
            .from('posts')
            .select('*')
            .eq('id', postId)
            .eq('is_deleted', false)
            .single(),
        ])

        const userIsAdmin = userData?.is_admin || false
        setIsAdmin(userIsAdmin)

        if (postError || !postData) {
          startNavigation()
          router.push('/')
          return
        }

        // Solo el autor o un admin del sitio: los moderadores de canal no
        // pueden editar posts ajenos
        if (postData.user_id !== user.id && !userIsAdmin) {
          startNavigation()
          router.push(`/post/${postId}`)
          return
        }

        // Check edit window only for non-admins and published posts
        // Drafts can be edited without time limit
        let remaining = 0
        if (!userIsAdmin && postData.status === 'published') {
          remaining = checkEditWindow(postData.created_at)
          if (remaining <= 0) {
            startNavigation()
            router.push(`/post/${postId}`)
            return
          }
        }

        setPost(postData)
        setTitle(postData.title)
        setContent(postData.content || '')
        setTags(postData.tags || [])
        setExistingImageUrl(postData.image_url || null)
        setTimeRemaining(remaining)
        setIsAuthorized(true)

        // Load YouTube video URL if exists
        if (postData.video_url) {
          setYoutubeUrl(postData.video_url)
          setYoutubeThumbnail(getYouTubeThumbnailUrl(postData.video_url))
        }

        // Cargar tags del grupo si el post pertenece a un grupo
        if (postData.group_id) {
          const { data: tagsData } = await supabase
            .from('group_tags')
            .select('*')
            .eq('group_id', postData.group_id)
            .order('created_at', { ascending: true })

          if (tagsData) {
            setGroupTags(tagsData)
          }
        }
      } catch {
        setLoadError('Error al cargar el post')
      } finally {
        setLoading(false)
      }
    }

    fetchPost()
  }, [postId, router, supabase, checkEditWindow])

  useEffect(() => {
    if (!isAuthorized || timeRemaining <= 0 || !hasTimeLimit) return

    const timer = setInterval(() => {
      setTimeRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer)
          startNavigation()
          router.push(`/post/${postId}`)
          return 0
        }
        return prev - 1
      })
    }, 1000)

    return () => clearInterval(timer)
  }, [isAuthorized, timeRemaining, router, postId, hasTimeLimit])

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      const validation = validateFile(file, {
        maxSizeMB: 50,
        allowedTypes: ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
      })

      if (!validation.valid) {
        toast.error(validation.error || 'Error al validar la imagen')
        return
      }

      setPreparingImage(true)
      const compressedFile = await compressImage(file)
      setImage(compressedFile)
      const reader = new FileReader()
      reader.onloadend = () => {
        setImagePreview(reader.result as string)
        setPreparingImage(false)
      }
      reader.readAsDataURL(compressedFile)
    }
  }

  const removeImage = () => {
    setImage(null)
    setImagePreview(null)
    setExistingImageUrl(null)
  }

  const handlePaste = useCallback(async (e: ClipboardEvent) => {
    const items = e.clipboardData?.items
    if (!items) return

    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      if (item.type.indexOf('image') !== -1) {
        e.preventDefault()
        const blob = item.getAsFile()
        if (blob) {
          const file = new File([blob], `pasted-image-${Date.now()}.png`, { type: blob.type })

          const validation = validateFile(file, {
            maxSizeMB: 50,
            allowedTypes: ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
          })

          if (!validation.valid) {
            toast.error(validation.error || 'Imagen no válida')
            return
          }

          setPreparingImage(true)
          const compressedFile = await compressImage(file)
          setImage(compressedFile)
          setExistingImageUrl(null)
          const reader = new FileReader()
          reader.onloadend = () => {
            setImagePreview(reader.result as string)
            setPreparingImage(false)
          }
          reader.readAsDataURL(compressedFile)
        }
        break
      }
    }
  }, [])

  useEffect(() => {
    document.addEventListener('paste', handlePaste)
    return () => {
      document.removeEventListener('paste', handlePaste)
    }
  }, [handlePaste])

  const handleYoutubeUrlChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const url = e.target.value
    if (!url.trim()) {
      removeYoutube()
      return
    }
    setYoutubeUrl(url)
    setYoutubeThumbnail(getYouTubeThumbnailUrl(url))
  }

  const useYoutubeThumbnail = () => {
    if (youtubeThumbnail) {
      setExistingImageUrl(youtubeThumbnail)
      setImage(null)
      setImagePreview(null)
    }
  }

  const removeYoutube = () => {
    setYoutubeUrl('')
    setYoutubeThumbnail(null)
    // La página del post también muestra el video a partir de su thumbnail
    if (existingImageUrl && getYouTubeEmbedUrlFromThumbnail(existingImageUrl)) {
      setExistingImageUrl(null)
    }
  }

  const isMissingVideoUrlColumn = (error: unknown): boolean => {
    if (!error || typeof error !== 'object') return false
    const maybeError = error as { code?: string; message?: string }
    return maybeError.code === '42703' || maybeError.message?.includes('video_url') === true
  }

  const uploadImage = async (file: File): Promise<string | null> => {
    const validation = validateFile(file, {
      maxSizeMB: 50,
      allowedTypes: ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
    })

    if (!validation.valid) {
      toast.error(validation.error || 'Error al validar la imagen')
      return null
    }

    const fileExt = file.name.split('.').pop()
    const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`
    const filePath = `posts/${fileName}`

    const { error: uploadError } = await supabase.storage
      .from('images')
      .upload(filePath, file, { contentType: file.type || 'image/webp', upsert: true })

    if (uploadError) {
      console.error('Error uploading image:', uploadError)
      throw new Error(`No se pudo subir la imagen: ${uploadError.message}`)
    }

    const { data: { publicUrl } } = supabase.storage
      .from('images')
      .getPublicUrl(filePath)

    return publicUrl
  }

  const handleDelete = async () => {
    if (!post) return
    
    setDeleting(true)

    try {
      const { data: deletedRows, error: deleteError } = await supabase
        .from('posts')
        .update({
          is_deleted: true,
          deleted_at: new Date().toISOString(),
        })
        .eq('id', postId)
        .select('id')

      if (deleteError) {
        throw deleteError
      }
      // Un UPDATE bloqueado por RLS no da error: devuelve 0 filas
      if (deletedRows.length === 0) {
        throw new Error('No tienes permisos para eliminar este post')
      }
      await refreshPublicList('posts')

      // Redirigir al grupo o a la página principal
      if (post.group_id) {
        const { data: groupData } = await supabase
          .from('groups')
          .select('slug')
          .eq('id', post.group_id)
          .single()
        
        if (groupData) {
          startNavigation()
          router.push(`/channel/${groupData.slug}`)
        } else {
          startNavigation()
          router.push('/')
        }
      } else {
        startNavigation()
        router.push('/')
      }
      router.refresh()
    } catch (error) {
      toast.error(getErrorMessage(error, 'Error al eliminar el post'))
      setDeleting(false)
      setShowDeleteConfirm(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!title.trim()) {
      toast.error('El título es obligatorio')
      return
    }

    if (hasTimeLimit && timeRemaining <= 0) {
      toast.error('El tiempo de edición ha expirado')
      return
    }

    const videoUrl = normalizeYouTubeUrl(youtubeUrl)
    if (youtubeUrl.trim() && !videoUrl) {
      toast.error('La URL de YouTube no es válida')
      return
    }

    setSaving(true)

    try {
      let imageUrl = existingImageUrl

      // Si hay una nueva imagen, subirla
      if (image) {
        const uploadedUrl = await uploadImage(image)
        if (!uploadedUrl) {
          setSaving(false)
          return
        }
        imageUrl = uploadedUrl
      }

      const baseUpdatePayload = {
        title: title.trim(),
        content: content.trim() || null,
        tags: tags,
        image_url: imageUrl,
        edited_at: new Date().toISOString(),
      }

      let updateResponse = await supabase
        .from('posts')
        .update({ ...baseUpdatePayload, video_url: videoUrl })
        .eq('id', postId)
        .select('id')

      if (updateResponse.error && isMissingVideoUrlColumn(updateResponse.error)) {
        updateResponse = await supabase
          .from('posts')
          .update(baseUpdatePayload)
          .eq('id', postId)
          .select('id')
      }

      if (updateResponse.error) {
        throw updateResponse.error
      }
      if (updateResponse.data.length === 0) {
        throw new Error('No tienes permisos para editar este post')
      }

      await refreshPublicList('posts')
      startNavigation()
      router.push(`/post/${postId}`)
      router.refresh()
    } catch (error) {
      toast.error(getErrorMessage(error, 'Error al actualizar el post'))
      setSaving(false)
    }
  }

  const loadErrorBox = loadError && (
    <div className="mb-6 bg-destructive/10 border border-destructive/30 rounded-xl p-4 flex items-center gap-3">
      <AlertCircle className="h-5 w-5 text-destructive flex-shrink-0" />
      <p className="text-sm text-destructive">{loadError}</p>
    </div>
  )

  if (loading || !isAuthorized || !post) {
    if (loadErrorBox) {
      return (
        <main className="fade-in min-h-screen bg-background">
          <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-8 pb-16">{loadErrorBox}</div>
        </main>
      )
    }

    // Sin permiso se está redirigiendo: el esqueleto evita una página en blanco.
    return (
      <main className="min-h-screen bg-background" aria-busy="true">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-8 pb-16">
          <div className="flex items-center justify-between mb-6">
            <div className="skeleton h-8 w-40" />
            <div className="skeleton h-8 w-36" />
          </div>
          <div className="bg-card border border-border rounded-xl p-6">
            <div className="skeleton mb-2 h-5 w-16" />
            <div className="skeleton mb-5 h-[46px]" />
            <div className="skeleton mb-2 h-5 w-48" />
            <div className="skeleton mb-3 mt-3 h-[38px]" />
            <div className="skeleton mb-5 h-4 w-64" />
            <div className="skeleton mb-2 h-5 w-32" />
            <div className="skeleton mb-5 h-40" />
            <div className="skeleton mb-2 h-5 w-44" />
            <div className="skeleton mb-6 h-[46px]" />
            <div className="skeleton mb-2 h-[30px] w-24" />
            <div className="skeleton mb-6 h-[188px]" />
            <div className="flex items-center justify-between gap-3">
              <div className="skeleton h-[38px] w-36" />
              <div className="skeleton h-[38px] w-40" />
            </div>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="fade-in min-h-screen bg-background">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-8 pb-16">
        <div className="flex items-center justify-between mb-6">
          <Link href={`/post/${postId}`} className="flex items-center gap-2 hover:opacity-80 transition-opacity">
            <ArrowLeft className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold text-foreground">Editar post</h1>
          </Link>
          {isAdmin ? (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium bg-primary/10 text-primary">
              <Clock className="h-4 w-4" />
              <span>Sin límite de tiempo (Admin)</span>
            </div>
          ) : hasTimeLimit ? (
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium tabular-nums transition-colors duration-300 ease-out ${
              timeRemaining < 60 
                ? 'bg-destructive/10 text-destructive' 
                : 'bg-up/10 text-up'
            }`}>
              <Clock className="h-4 w-4" />
              <span>{formatTimeRemaining(timeRemaining)} restantes</span>
            </div>
          ) : null}
        </div>

        {loadErrorBox}

        <form onSubmit={handleSubmit} className="bg-card border border-border rounded-xl p-6">
          <div className="mb-5">
            <label htmlFor="title" className="block text-sm font-medium text-foreground mb-2">
              Título <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="¿De qué quieres hablar?"
              className="field"
              maxLength={300}
              required
              disabled={saving}
            />
          </div>

          {/* Tags Field */}
          <div className="mb-5">
            <label className="block text-sm font-medium text-foreground mb-2">
              Tags (opcional) - Máximo 5
            </label>
            <TagInput 
              selectedTags={tags} 
              onChange={setTags} 
              maxTags={5} 
              groupTags={groupTags}
            />
          </div>

          {/* Image Field */}
          <div className="mb-5">
            <label className="block text-sm font-medium text-foreground mb-2">
              Imagen (opcional)
            </label>
            <AutoHeight id={imagePreview || existingImageUrl || 'empty'}>
              {(imagePreview || existingImageUrl) ? (
                <div className="relative w-full h-64 rounded-xl overflow-hidden border border-border">
                  <FadeImage
                    src={imagePreview || existingImageUrl || ''}
                    alt="Preview"
                    fill
                    className="object-cover"
                  />
                  <Presence>
                    {preparingImage && (
                      <div className="fade-in absolute left-0 top-0 flex h-full w-full items-center justify-center gap-2 rounded-xl bg-background/80 text-sm" role="status">
                        <span aria-hidden className="spinner" />
                        Preparando imagen...
                      </div>
                    )}
                  </Presence>
                  <button
                    type="button"
                    onClick={removeImage}
                    aria-label="Quitar imagen"
                    disabled={saving}
                    className="absolute top-2 right-2 z-10 bg-destructive text-white dark:text-background rounded-full p-1.5 hover:bg-destructive/90 transition shadow-lg disabled:opacity-50"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center relative w-full h-40 border-2 border-dashed border-input rounded-xl cursor-pointer hover:border-primary hover:bg-muted/50 transition-all focus-within:ring-2 focus-within:ring-ring">
                  <SwapMotion id={preparingImage ? 'preparing' : 'empty'} className="flex flex-col items-center px-4 text-center">
                    {preparingImage ? (
                      <span className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                        <span aria-hidden className="spinner" />
                        Preparando imagen...
                      </span>
                    ) : (
                      <>
                        <div className="w-12 h-12 bg-muted rounded-full flex items-center justify-center mb-3">
                          <ImageIcon className="h-6 w-6 text-muted-foreground" />
                        </div>
                        <span className="text-sm text-muted-foreground">Elige una imagen</span>
                        <span className="text-xs text-muted-foreground mt-1">Hasta 50MB, se reduce y convierte a WebP. GIF hasta 5MB</span>
                      </>
                    )}
                  </SwapMotion>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageChange}
                    className="sr-only"
                    disabled={saving}
                  />
                </label>
              )}
            </AutoHeight>
          </div>

          {/* YouTube Video */}
          <div className="mb-6">
            <label htmlFor="youtubeUrl" className="block text-sm font-medium text-foreground mb-2">
              <Youtube className="h-4 w-4 inline mr-1" />
              Video de YouTube
              <span className="text-xs text-muted-foreground font-normal ml-2">(opcional)</span>
            </label>
            <div className="relative">
              <LinkIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="url"
                id="youtubeUrl"
                value={youtubeUrl}
                onChange={handleYoutubeUrlChange}
                placeholder="https://youtube.com/watch?v=..."
                className="field pl-10 pr-12"
                disabled={saving}
              />
              {/* Dentro del campo: al aparecer no estrecha lo que se está escribiendo. */}
              <Presence>
                {youtubeUrl && (
                  <div className="fade-in absolute inset-y-0 right-1 flex items-center">
                    <button
                      type="button"
                      onClick={removeYoutube}
                      aria-label="Quitar video"
                      className="icon-btn h-9 w-9"
                      disabled={saving}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </Presence>
            </div>
            <Collapse open={Boolean(youtubeThumbnail)}>
              {youtubeThumbnail && (
                <div className="flex flex-wrap items-center gap-2 pt-2 text-xs text-muted-foreground">
                  <FadeImage
                    src={youtubeThumbnail}
                    alt="Thumbnail"
                    width={120}
                    height={68}
                    className="rounded object-cover"
                  />
                  <span>Thumbnail listo para usar</span>
                  <button
                    type="button"
                    onClick={useYoutubeThumbnail}
                    className="btn btn-primary ml-auto"
                    disabled={saving}
                  >
                    Usar thumbnail
                  </button>
                </div>
              )}
            </Collapse>
          </div>

          <div className="mb-6">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="content" className="block text-sm font-medium text-foreground">
                Contenido
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowMarkdownHelp(!showMarkdownHelp)}
                  aria-expanded={showMarkdownHelp}
                  className="text-xs text-primary hover:underline flex items-center gap-1"
                  disabled={saving}
                >
                  <HelpCircle className="h-3 w-3" />
                  <SwapMotion as="span" id={showMarkdownHelp ? 'hide' : 'show'}>
                    {showMarkdownHelp ? 'Ocultar ayuda' : 'Usar Markdown'}
                  </SwapMotion>
                </button>
                <div className="border border-input rounded-lg overflow-hidden">
                  <div className="relative flex items-center gap-1">
                    <SlidingIndicator className="bg-primary" />
                    <button
                      type="button"
                      onClick={() => {
                        setEditMode(true)
                        setShowPreview(false)
                      }}
                      aria-pressed={editMode && !showPreview}
                      className={`relative whitespace-nowrap px-3 py-1.5 text-xs flex items-center gap-1 transition-colors ${
                        editMode && !showPreview
                          ? 'indicated bg-primary text-primary-foreground'
                          : 'hover:bg-muted'
                      }`}
                      disabled={saving}
                    >
                      <Code className="h-3 w-3" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditMode(false)
                        setShowPreview(true)
                      }}
                      onPointerEnter={preloadCodeBlock}
                      onFocus={preloadCodeBlock}
                      aria-pressed={showPreview && !editMode}
                      className={`relative whitespace-nowrap px-3 py-1.5 text-xs flex items-center gap-1 transition-colors ${
                        showPreview && !editMode
                          ? 'indicated bg-primary text-primary-foreground'
                          : 'hover:bg-muted'
                      }`}
                      disabled={saving}
                    >
                      <Eye className="h-3 w-3" />
                      Vista previa
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <Collapse open={showMarkdownHelp}>
              <div className="pb-3">
                <div className="bg-muted/50 rounded-lg p-3 text-xs">
                  <p className="font-medium text-foreground mb-2">Sintaxis Markdown:</p>
                  <div className="grid grid-cols-2 gap-2 text-muted-foreground">
                    <div><code className="bg-background px-1 rounded">**texto**</code> negrita</div>
                    <div><code className="bg-background px-1 rounded">*texto*</code> cursiva</div>
                    <div><code className="bg-background px-1 rounded">`código`</code> código inline</div>
                    <div><code className="bg-background px-1 rounded">```código```</code> bloque</div>
                    <div><code className="bg-background px-1 rounded">[texto](url)</code> enlace</div>
                    <div><code className="bg-background px-1 rounded">- item</code> lista</div>
                    <div><code className="bg-background px-1 rounded"># título</code> título</div>
                    <div><code className="bg-background px-1 rounded">&gt; quote</code> cita</div>
                  </div>
                </div>
              </div>
            </Collapse>

            <AutoHeight id={showPreview ? 'preview' : 'edit'}>
              {showPreview ? (
                <div className="w-full min-h-[150px] p-3 bg-muted border border-input rounded-lg">
                  {content ? (
                    <MarkdownContent content={content} />
                  ) : (
                    <p className="text-muted-foreground text-sm italic">Sin contenido...</p>
                  )}
                </div>
              ) : (
                <textarea
                  id="content"
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder={`Comparte tus ideas, código o experiencias...

Puedes usar Markdown:
- **negrita**
- *cursiva*
- \`código\`
- [links](https://ejemplo.com)`}
                  className="field resize-none font-mono text-sm"
                  rows={8}
                  disabled={saving}
                />
              )}
            </AutoHeight>
            <ImageHostWarning content={content} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(true)}
              disabled={saving || deleting}
              className="btn btn-outline"
            >
              <Trash2 className="h-4 w-4" />
              Eliminar post
            </button>
            <div className="flex gap-3 ml-auto">
              <Link
                href={`/post/${postId}`}
                className="btn btn-outline"
              >
                Cancelar
              </Link>
              <button
                type="submit"
                disabled={saving || !title.trim() || (hasTimeLimit && timeRemaining <= 0) || !hasChanges()}
                className="btn btn-primary"
              >
                <Pending on={saving}>
                  <Save className="h-4 w-4" />
                  Guardar cambios
                </Pending>
              </button>
            </div>
          </div>
        </form>

        <div className="mt-6 bg-muted/50 rounded-xl p-4 text-sm">
          <p className="font-medium text-foreground mb-2">Información de edición:</p>
          <ul className="text-xs text-muted-foreground space-y-1">
            <li>Solo puedes editar posts publicados dentro de los primeros {EDIT_WINDOW_MINUTES} minutos después de publicarlos</li>
            <li>Los posts editados mostrarán la fecha de última edición</li>
            <li>El título es obligatorio, el contenido es opcional</li>
          </ul>
        </div>

        <div className="mt-6 bg-muted/50 rounded-xl p-4 text-sm">
          <p className="font-medium text-foreground mb-2">Formato Markdown soportado:</p>
          <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
            <div><code className="bg-muted px-1 rounded">**texto**</code> negrita</div>
            <div><code className="bg-muted px-1 rounded">*texto*</code> cursiva</div>
            <div><code className="bg-muted px-1 rounded">`código`</code> código inline</div>
            <div><code className="bg-muted px-1 rounded">```código```</code> bloque de código</div>
            <div><code className="bg-muted px-1 rounded">[texto](url)</code> enlace</div>
            <div><code className="bg-muted px-1 rounded">- item</code> lista</div>
          </div>
        </div>
      </div>

      {/* Diálogo de confirmación de eliminación */}
      <Presence>
        {showDeleteConfirm && (
          <Dialog title="¿Eliminar este post?" onClose={() => !deleting && setShowDeleteConfirm(false)}>
            <p className="mt-2 text-muted-foreground">Dejará de verse para todos.</p>
              <div className="mt-6 flex justify-end gap-2">
                <button
                  onClick={() => setShowDeleteConfirm(false)}
                  disabled={deleting}
                  className="btn btn-outline"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleDelete}
                  disabled={deleting}
                  className="btn btn-danger"
                >
                  <Pending on={deleting}>
                    <Trash2 className="h-4 w-4" />
                    Eliminar
                  </Pending>
                </button>
              </div>
          </Dialog>
        )}
      </Presence>
    </main>
  )
}
