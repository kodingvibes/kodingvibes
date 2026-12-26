'use client'

import { createClient } from '@/lib/supabase/client'
import { getDbErrorMessage } from '@/lib/db-errors'
import { toast } from '@/lib/feedback'
import { startNavigation } from '@/lib/motion'
import { refreshPublicList } from '@/lib/revalidate'
import { Link, useRouter } from '@/i18n/navigation'
import { useState, useEffect, useCallback } from 'react'
import { ImageIcon, X, Eye, Code, Youtube, Link as LinkIcon, HelpCircle } from 'lucide-react'
import { AutoHeight } from '@/components/motion/AutoHeight'
import { FadeImage } from '@/components/motion/FadeImage'
import { Pending } from '@/components/motion/Pending'
import { Collapse, Presence } from '@/components/motion/Presence'
import { SlidingIndicator } from '@/components/motion/SlidingIndicator'
import { SwapMotion } from '@/components/motion/SwapMotion'
import MarkdownContent, { preloadCodeBlock } from '@/components/MarkdownContent'
import ImageHostWarning from '@/components/ImageHostWarning'
import { validateString, validateFile, checkUserRateLimit } from '@/lib/security/validation'
import { compressImage } from '@/lib/utils'
import { getYouTubeThumbnailUrl, normalizeYouTubeUrl } from '@/lib/youtube'
import TagInput from '@/components/TagInput'
import ChannelSelector from '@/components/ChannelSelector'
import type { Tables, TablesInsert } from '@/types/database'

type Group = Tables<'groups'>
type GroupTag = Tables<'group_tags'>

export default function SubmitPage() {
  const router = useRouter()

  // Read ?channel=/?group= on the client. useSearchParams() would force the
  // whole route into a client-side rendering bailout, so the page would ship an
  // empty body to clients that do not run the React bundle.
  const [preselectedGroupId, setPreselectedGroupId] = useState<string | null>(null)
  const [paramsReady, setParamsReady] = useState(false)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    setPreselectedGroupId(params.get('channel') || params.get('group'))
    setParamsReady(true)
  }, [])

  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [image, setImage] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [preparingImage, setPreparingImage] = useState(false)
  const [pendingAction, setPendingAction] = useState<'draft' | 'published' | null>(null)
  const loading = pendingAction !== null
  const [showPreview, setShowPreview] = useState(false)
  const [showMarkdownHelp, setShowMarkdownHelp] = useState(false)
  const [editMode, setEditMode] = useState(true)

  const [youtubeUrl, setYoutubeUrl] = useState('')
  const [youtubeThumbnail, setYoutubeThumbnail] = useState<string | null>(null)

  const [groups, setGroups] = useState<Group[]>([])
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(preselectedGroupId)
  const [loadingGroups, setLoadingGroups] = useState(true)
  const [groupTags, setGroupTags] = useState<GroupTag[]>([])
  const [canPost, setCanPost] = useState(true)
  const [postPermissionError, setPostPermissionError] = useState<string | null>(null)
  const supabase = createClient()

  useEffect(() => {
    if (!paramsReady) return

    let cancelled = false
    const fetchGroups = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (cancelled) return

      if (!user) {
        setLoadingGroups(false)
        return
      }

      const { data: memberships } = await supabase
        .from('group_members')
        .select('groups(*)')
        .eq('user_id', user.id)
      if (cancelled) return

      const memberGroups = (memberships || [])
        .map((membership) => membership.groups)
        .filter((group): group is Group => Boolean(group && group.is_active))
        .sort((a, b) => (b.member_count || 0) - (a.member_count || 0))

      setGroups(memberGroups)

      if (memberGroups.length > 0) {
        if (preselectedGroupId) {
          const preselectedExists = memberGroups.some((group) => group.id === preselectedGroupId)
          setSelectedGroupId(preselectedExists ? preselectedGroupId : memberGroups[0].id)
        } else {
          const comunidadGroup = memberGroups.find((group) => group.slug === 'comunidad')
          setSelectedGroupId(comunidadGroup ? comunidadGroup.id : memberGroups[0].id)
        }
      } else {
        setSelectedGroupId(null)
      }

      setLoadingGroups(false)
    }

    fetchGroups()
    return () => {
      cancelled = true
    }
  }, [preselectedGroupId, paramsReady, supabase])

  useEffect(() => {
    if (loadingGroups) return

    let cancelled = false
    const fetchGroupData = async () => {
      if (!selectedGroupId) {
        setGroupTags([])
        setCanPost(true)
        setPostPermissionError(null)
        return
      }

      const { data: { user } } = await supabase.auth.getUser()
      if (cancelled) return

      if (!user) {
        setGroupTags([])
        setCanPost(false)
        setPostPermissionError('Debes iniciar sesión para publicar')
        return
      }

      const [{ data: tagsData }, { data: membership }, { data: userData }] = await Promise.all([
        supabase
          .from('group_tags')
          .select('*')
          .eq('group_id', selectedGroupId)
          .order('created_at', { ascending: true }),
        supabase
          .from('group_members')
          .select('role')
          .eq('group_id', selectedGroupId)
          .eq('user_id', user.id)
          .maybeSingle(),
        supabase
          .from('users')
          .select('is_admin')
          .eq('id', user.id)
          .maybeSingle(),
      ])
      if (cancelled) return

      setGroupTags(tagsData || [])

      const selectedGroup = groups.find(g => g.id === selectedGroupId)
      if (!selectedGroup) {
        setCanPost(false)
        setPostPermissionError('Canal no encontrado')
        return
      }

      // Mismas excepciones que can_create_post_in_group() en la base de datos
      if (selectedGroup.created_by === user.id || userData?.is_admin) {
        setCanPost(true)
        setPostPermissionError(null)
        return
      }

      const postCreationType = selectedGroup.post_creation_type || 'anyone'

      if (!membership) {
        setCanPost(false)
        if (!selectedGroup.is_public) {
          setPostPermissionError('No eres miembro de este canal privado')
        } else {
          setPostPermissionError('No eres miembro de este canal')
        }
        return
      }

      if (postCreationType === 'anyone') {
        setCanPost(true)
        setPostPermissionError(null)
      } else if (postCreationType === 'moderators_admins') {
        if (membership.role === 'member') {
          setCanPost(false)
          setPostPermissionError('Solo moderadores y admins pueden crear posts en este canal')
        } else {
          setCanPost(true)
          setPostPermissionError(null)
        }
      } else if (postCreationType === 'admins_only') {
        if (membership.role !== 'admin') {
          setCanPost(false)
          setPostPermissionError('Solo admins pueden crear posts en este canal')
        } else {
          setCanPost(true)
          setPostPermissionError(null)
        }
      }
    }

    fetchGroupData()
    return () => {
      cancelled = true
    }
  }, [selectedGroupId, supabase, groups, loadingGroups])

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
            toast.error(validation.error)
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

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      const validation = validateFile(file, {
        maxSizeMB: 50,
        allowedTypes: ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
      })

      if (!validation.valid) {
        toast.error(validation.error)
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
  }

  const handleYoutubeUrlChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const url = e.target.value
    setYoutubeUrl(url)
    setYoutubeThumbnail(getYouTubeThumbnailUrl(url))
  }

  const useYoutubeThumbnail = () => {
    if (youtubeThumbnail) {
      setImagePreview(youtubeThumbnail)
      setImage(null)
    }
  }

  const removeYoutube = () => {
    setYoutubeUrl('')
    setYoutubeThumbnail(null)
    if (!image) {
      setImagePreview(null)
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
      toast.error(validation.error)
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
      toast.error(`No se pudo subir la imagen: ${uploadError.message}`)
      return null
    }

    const { data: { publicUrl } } = supabase.storage
      .from('images')
      .getPublicUrl(filePath)

    return publicUrl
  }

  const handleSubmit = async (e: React.FormEvent, postStatus: 'draft' | 'published' = 'published') => {
    e.preventDefault()

    if (!selectedGroupId) {
      toast.error('Debes seleccionar un canal para publicar')
      return
    }

    const titleValidation = validateString(title, {
      maxLength: 300,
      minLength: 5
    })

    if (!titleValidation.valid) {
      toast.error(`Error en título: ${titleValidation.error}`)
      return
    }

    let validatedContent: string | null = null
    if (content.trim()) {
      const contentValidation = validateString(content, {
        maxLength: 10000,
        minLength: 0
      })

      if (!contentValidation.valid) {
        toast.error(`Error en contenido: ${contentValidation.error}`)
        return
      }

      validatedContent = contentValidation.sanitized || content
    }

    setPendingAction(postStatus)
    let leaving = false

    try {
      const { data: { user } } = await supabase.auth.getUser()

      if (!user) {
        toast.error('Debes iniciar sesión para publicar')
        return
      }

      if (postStatus === 'published' && !checkUserRateLimit(user.id, 'post', 3, 3600000)) {
        toast.error('Has alcanzado el límite de posts. Por favor espera antes de publicar nuevamente.')
        return
      }

      let imageUrl = null
      if (image) {
        imageUrl = await uploadImage(image)
        if (!imageUrl) {
          return
        }
      } else if (youtubeThumbnail && !image) {
        imageUrl = youtubeThumbnail
      }

      const videoUrl = normalizeYouTubeUrl(youtubeUrl)

      const basePayload: TablesInsert<'posts'> = {
        title: titleValidation.sanitized || title.trim(),
        content: validatedContent,
        image_url: imageUrl,
        tags: tags,
        user_id: user.id,
        group_id: selectedGroupId,
        status: postStatus,
      }

      // El payload se arma como un solo objeto y no con un ternario: pasarle
      // una unión de dos formas a insert() hace que el chequeo de propiedades
      // sobrantes se resuelva contra una sola rama y rechace video_url.
      const payload: TablesInsert<'posts'> = { ...basePayload }
      if (videoUrl) {
        payload.video_url = videoUrl
      }

      let postResponse = await supabase
        .from('posts')
        .insert(payload)
        .select()
        .single()

      if (postResponse.error && videoUrl && isMissingVideoUrlColumn(postResponse.error)) {
        postResponse = await supabase
          .from('posts')
          .insert(basePayload)
          .select()
          .single()
      }

      if (postResponse.error) {
        throw postResponse.error
      }

      const post = postResponse.data
      leaving = true

      if (postStatus === 'draft') {
        startNavigation()
        router.push(`/drafts`)
      } else {
        await refreshPublicList('posts')
        const ogUrl = `https://www.kodingvibes.com/api/og?id=${post.id}&v=5`
        fetch(ogUrl, { method: 'GET', mode: 'no-cors' }).catch(() => {})
        startNavigation()
        router.push(`/post/${post.id}`)
      }
    } catch (error) {
      console.error('Error creating post:', error)
      leaving = false
      toast.error(getDbErrorMessage(error, 'Error al crear el post'))
    } finally {
      // Si ya se va a otra página, el botón sigue a la espera hasta que cambie.
      if (!leaving) setPendingAction(null)
    }
  }

  return (
    <main className="min-h-screen bg-background">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-8 pb-16">
        <h1 className="font-display mb-6 text-2xl font-semibold">Escribir un post</h1>

        <form onSubmit={handleSubmit} className="bg-card border border-border rounded-xl p-6">
          <AutoHeight id={loadingGroups ? 'loading' : 'ready'}>
            {loadingGroups ? (
              <div className="mb-5" aria-busy="true">
                <div className="skeleton mb-3 h-5 w-24" />
                <div className="skeleton h-[54px]" />
              </div>
            ) : (
              <ChannelSelector
                groups={groups}
                selectedGroupId={selectedGroupId}
                onSelect={(groupId) => {
                  if (groupId !== selectedGroupId) setTags([])
                  setSelectedGroupId(groupId)
                }}
                disabled={loading}
                error={postPermissionError}
              />
            )}
          </AutoHeight>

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
            />
          </div>

          <div className="mb-5">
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
                />
              )}
            </AutoHeight>
            <ImageHostWarning content={content} />
          </div>

          <div className="mb-6">
            <label className="block text-sm font-medium text-foreground mb-2">
              Imagen
              <span className="text-xs text-muted-foreground font-normal ml-2">(También puedes pegar imagen con Ctrl+V)</span>
            </label>

            <AutoHeight id={imagePreview || 'empty'}>
              {imagePreview ? (
                <div className="relative inline-block">
                  <FadeImage
                    src={imagePreview}
                    alt="Preview"
                    width={300}
                    height={200}
                    className="rounded-xl object-cover"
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
                    onClick={() => {
                      removeImage()
                      if (youtubeThumbnail) {
                        setImagePreview(youtubeThumbnail)
                        setImage(null)
                      }
                    }}
                    aria-label="Quitar imagen"
                    className="absolute top-2 right-2 z-10 bg-destructive text-white dark:text-background rounded-full p-1.5 hover:bg-destructive/90 transition-colors shadow-lg"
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
                  />
                </label>
              )}
            </AutoHeight>
          </div>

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
                  >
                    Usar thumbnail
                  </button>
                </div>
              )}
            </Collapse>
          </div>

          <div className="mb-6">
            <label className="block text-sm font-medium text-foreground mb-2">
              Tags
            </label>
            <TagInput
              selectedTags={tags}
              onChange={setTags}
              maxTags={5}
              groupTags={groupTags}
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <Link
              href="/"
              className="btn btn-outline"
            >
              Cancelar
            </Link>
            <button
              type="button"
              onClick={(e) => handleSubmit(e, 'draft')}
              disabled={loading || !title.trim() || !selectedGroupId || groups.length === 0 || !canPost}
              className="btn btn-outline"
            >
              <Pending on={pendingAction === 'draft'}>Guardar borrador</Pending>
            </button>
            <button
              type="button"
              onClick={(e) => handleSubmit(e, 'published')}
              disabled={loading || !title.trim() || !selectedGroupId || groups.length === 0 || !canPost}
              className="btn btn-primary"
            >
              <Pending on={pendingAction === 'published'}>Publicar</Pending>
            </button>
          </div>
        </form>
      </div>
    </main>
  )
}
