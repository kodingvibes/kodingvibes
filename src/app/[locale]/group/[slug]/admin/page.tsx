'use client'

import { createClient } from '@/lib/supabase/client'
import { ChannelIcon } from '@/components/ui/Avatar'
import { channelColor } from '@/lib/channel-color'
import { getDbErrorMessage } from '@/lib/db-errors'
import { confirmAction } from '@/lib/feedback'
import { useParams } from 'next/navigation'
import { Link, useRouter } from '@/i18n/navigation'
import { useEffect, useState } from 'react'
import { 
  ArrowLeft, Plus, Trash2, AlertCircle, 
  Check, Tag, Palette, Settings, Users, Shield, 
  Search, ChevronLeft, ChevronRight, 
  Upload, X
} from 'lucide-react'
import Image from 'next/image'
import { compressImage } from '@/lib/utils'
import { validateFile } from '@/lib/security/validation'
import { LoadingSpinner } from '@/components/ui/Loading'
import type { Tables } from '@/types/database'
import { getPublicProfileHref } from '@/lib/profile'

type Group = Tables<'groups'>
type GroupTag = {
  id: string
  name: string
  color: string
  created_at: string
}

type GroupMember = {
  id: string
  user_id: string
  role: 'member' | 'moderator' | 'admin'
  joined_at: string
  users: {
    username: string | null
    name: string | null
    avatar_url: string | null
  }
}

const getMemberLabel = (member: GroupMember) =>
  member.users.username ?? member.users.name ?? 'usuario'

function MemberAvatar({ member }: { member: GroupMember }) {
  const [imageError, setImageError] = useState(false)
  const label = getMemberLabel(member)

  if (member.users.avatar_url && !imageError) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={member.users.avatar_url}
        alt={label}
        className="w-10 h-10 rounded-full object-cover"
        onError={() => setImageError(true)}
      />
    )
  }

  return (
    <div className="w-10 h-10 rounded-full bg-primary flex items-center justify-center text-primary-foreground font-semibold text-sm">
      {label.charAt(0).toUpperCase()}
    </div>
  )
}

type TabType = 'settings' | 'tags' | 'moderators'

export default function GroupAdminPage() {
  const router = useRouter()
  const params = useParams()
  const slug = params.slug as string
  
  const [activeTab, setActiveTab] = useState<TabType>('settings')
  const [group, setGroup] = useState<Group | null>(null)
  const [tags, setTags] = useState<GroupTag[]>([])
  const [members, setMembers] = useState<GroupMember[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deletingTag, setDeletingTag] = useState<string | null>(null)
  const [changingRole, setChangingRole] = useState<string | null>(null)
  const [removingMember, setRemovingMember] = useState<string | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [isCreator, setIsCreator] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  
  // Settings tab state
  const [groupName, setGroupName] = useState('')
  const [groupDescription, setGroupDescription] = useState('')
  const [groupColor, setGroupColor] = useState('#6366f1')
  const [groupPostCreationType, setGroupPostCreationType] = useState('anyone')
  const [groupIconUrl, setGroupIconUrl] = useState<string | null>(null)
  const [groupBannerUrl, setGroupBannerUrl] = useState<string | null>(null)
  const [newIconFile, setNewIconFile] = useState<File | null>(null)
  const [newBannerFile, setNewBannerFile] = useState<File | null>(null)
  const [iconPreview, setIconPreview] = useState<string | null>(null)
  const [bannerPreview, setBannerPreview] = useState<string | null>(null)
  
  // Tags tab state
  const [newTagName, setNewTagName] = useState('')
  const [newTagColor, setNewTagColor] = useState('#6366f1')
  
  // Moderators tab state
  const [searchQuery, setSearchQuery] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const [newMemberUsername, setNewMemberUsername] = useState('')
  const [canAddMembers, setCanAddMembers] = useState(false)
  const [canManageTags, setCanManageTags] = useState(false)
  const membersPerPage = 10
  
  const supabase = createClient()

  useEffect(() => {
    const fetchData = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) {
          router.push('/channels')
          return
        }

        // Fetch group
        const { data: groupData, error: groupError } = await supabase
          .from('groups')
          .select('*')
          .eq('slug', slug)
          .eq('is_active', true)
          .single()

        if (groupError || !groupData) {
          router.push('/channels')
          return
        }

        setGroup(groupData)
        setGroupName(groupData.name)
        setGroupDescription(groupData.description || '')
        setGroupColor(groupData.color || '#6366f1')
        setGroupPostCreationType(groupData.post_creation_type || 'anyone')
        setGroupIconUrl(groupData.icon_url || null)
        setGroupBannerUrl(groupData.banner_url || null)

        const [{ data: memberData }, { data: userData }] = await Promise.all([
          supabase
            .from('group_members')
            .select('role')
            .eq('group_id', groupData.id)
            .eq('user_id', user.id)
            .maybeSingle(),
          supabase
            .from('users')
            .select('is_admin')
            .eq('id', user.id)
            .maybeSingle(),
        ])

        const userIsCreator = groupData.created_by === user.id
        const userIsGroupStaff = userIsCreator || memberData?.role === 'admin' || memberData?.role === 'moderator'

        if (!userIsGroupStaff && !userData?.is_admin) {
          router.push(`/channel/${slug}`)
          return
        }

        setIsAdmin(true)
        setIsCreator(userIsCreator)
        setCanManageTags(userIsGroupStaff)
        setCanAddMembers(userIsCreator || memberData?.role === 'admin')

        // Un admin del sitio ajeno al canal solo puede cambiar los ajustes
        if (!userIsGroupStaff) return

        const [
          { data: tagsData, error: tagsError },
          { data: membersData, error: membersError },
        ] = await Promise.all([
          supabase
            .from('group_tags')
            .select('*')
            .eq('group_id', groupData.id)
            .order('created_at', { ascending: true }),
          supabase
            .from('group_members')
            .select(`
              id,
              user_id,
              role,
              joined_at,
              users (
                username,
                name,
                avatar_url
              )
            `)
            .eq('group_id', groupData.id)
            .order('joined_at', { ascending: true }),
        ])

        if (tagsError) {
          console.error('Error fetching tags:', tagsError)
        } else {
          setTags(tagsData || [])
        }

        if (membersError) {
          console.error('Error fetching members:', membersError)
        } else {
          setMembers((membersData || []) as GroupMember[])
        }
      } catch (err) {
        console.error('Error:', err)
        setError('Error al cargar los datos')
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [slug, router, supabase])

  const uploadImage = async (file: File, type: 'icon' | 'banner'): Promise<string | null> => {
    const fileExt = file.name.split('.').pop()
    const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`
    const filePath = `groups/${type}s/${group?.id}/${fileName}`

    const { error: uploadError } = await supabase.storage
      .from('images')
      .upload(filePath, file, { contentType: file.type || 'image/webp', upsert: true })

    if (uploadError) {
      console.error(`Error uploading ${type}:`, uploadError)
      return null
    }

    const { data: { publicUrl } } = supabase.storage
      .from('images')
      .getPublicUrl(filePath)

    return publicUrl
  }

  const handleIconChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const validation = validateFile(file, {
      maxSizeMB: 5,
      allowedTypes: ['image/jpeg', 'image/png', 'image/gif', 'image/webp'],
    })
    if (!validation.valid) {
      setError(validation.error || 'Imagen no válida')
      return
    }

    const reader = new FileReader()
    reader.onloadend = () => {
      setIconPreview(reader.result as string)
      setNewIconFile(file)
    }
    reader.readAsDataURL(file)
  }

  const handleBannerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const validation = validateFile(file, {
      maxSizeMB: 25,
      allowedTypes: ['image/jpeg', 'image/png', 'image/gif', 'image/webp'],
    })
    if (!validation.valid) {
      setError(validation.error || 'Imagen no válida')
      return
    }

    const reader = new FileReader()
    reader.onloadend = () => {
      setBannerPreview(reader.result as string)
      setNewBannerFile(file)
    }
    reader.readAsDataURL(file)
  }

  const removeIcon = () => {
    setNewIconFile(null)
    setIconPreview(null)
    setGroupIconUrl(null)
  }

  const removeBanner = () => {
    setNewBannerFile(null)
    setBannerPreview(null)
    setGroupBannerUrl(null)
  }

  const handleUpdateGroupSettings = async () => {
    if (!groupName.trim()) {
      setError('El nombre del canal no puede estar vacío')
      return
    }

    if (!group) return

    setSaving(true)
    setError(null)
    setSuccess(null)

    try {
      let finalIconUrl = groupIconUrl
      let finalBannerUrl = groupBannerUrl

      if (newIconFile) {
        const compressedFile = await compressImage(newIconFile, { maxSizeMB: 1 })
        const uploadedUrl = await uploadImage(compressedFile, 'icon')
        if (uploadedUrl) {
          finalIconUrl = uploadedUrl
        }
      }

      if (newBannerFile) {
        const compressedFile = await compressImage(newBannerFile, { maxSizeMB: 2 })
        const uploadedUrl = await uploadImage(compressedFile, 'banner')
        if (uploadedUrl) {
          finalBannerUrl = uploadedUrl
        }
      }

      const { data: updatedRows, error: updateError } = await supabase
        .from('groups')
        .update({
          name: groupName.trim(),
          description: groupDescription.trim() || null,
          color: groupColor,
          post_creation_type: groupPostCreationType,
          icon_url: finalIconUrl,
          banner_url: finalBannerUrl
        })
        .eq('id', group.id)
        .select('id')

      if (updateError) {
        console.error('Error updating channel:', updateError)
        setError(getDbErrorMessage(updateError, 'Error al actualizar el canal'))
        return
      }
      // Un UPDATE bloqueado por RLS no da error: devuelve 0 filas
      if (updatedRows.length === 0) {
        setError('Solo el creador del canal puede cambiar los ajustes')
        return
      }

      setGroup({
        ...group,
        name: groupName.trim(),
        description: groupDescription.trim() || null,
        color: groupColor,
        post_creation_type: groupPostCreationType,
        icon_url: finalIconUrl,
        banner_url: finalBannerUrl
      })

      setGroupIconUrl(finalIconUrl)
      setGroupBannerUrl(finalBannerUrl)
      setNewIconFile(null)
      setNewBannerFile(null)
      setIconPreview(null)
      setBannerPreview(null)
      
      setSuccess('Configuración del canal actualizada')
      setTimeout(() => setSuccess(null), 3000)
    } catch (err) {
      console.error('Error:', err)
      setError('Error al actualizar el canal')
    } finally {
      setSaving(false)
    }
  }

  const handleAddTag = async () => {
    if (!newTagName.trim()) {
      setError('El nombre del tag no puede estar vacío')
      return
    }

    if (tags.length >= 10) {
      setError('No puedes tener más de 10 tags en un canal')
      return
    }

    if (!group) return

    setSaving(true)
    setError(null)
    setSuccess(null)

    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        setError('Debes estar autenticado')
        return
      }

      const { data, error: insertError } = await supabase
        .from('group_tags')
        .insert({
          group_id: group.id,
          name: newTagName.trim(),
          color: newTagColor,
          created_by: user.id
        })
        .select()
        .single()

      if (insertError) {
        if (insertError.message.includes('duplicate')) {
          setError('Ya existe un tag con ese nombre en este canal')
        } else {
          setError('Error al crear el tag: ' + insertError.message)
        }
        return
      }

      setTags([...tags, data])
      setNewTagName('')
      setNewTagColor('#6366f1')
      setSuccess('Tag creado')
      
      setTimeout(() => setSuccess(null), 3000)
    } catch (err) {
      console.error('Error:', err)
      setError('Error al crear el tag')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteTag = async (tagId: string) => {
    if (!(await confirmAction('¿Estás seguro de que quieres eliminar este tag?'))) {
      return
    }

    setDeletingTag(tagId)
    setError(null)
    setSuccess(null)

    try {
      const { error: deleteError } = await supabase
        .from('group_tags')
        .delete()
        .eq('id', tagId)

      if (deleteError) {
        setError('Error al eliminar el tag: ' + deleteError.message)
        return
      }

      setTags(tags.filter(tag => tag.id !== tagId))
      setSuccess('Tag eliminado')
      
      setTimeout(() => setSuccess(null), 3000)
    } catch (err) {
      console.error('Error:', err)
      setError('Error al eliminar el tag')
    } finally {
      setDeletingTag(null)
    }
  }

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!group || !newMemberUsername.trim()) return

    setSaving(true)
    setError(null)
    setSuccess(null)

    try {
      const { error: addError } = await supabase.rpc('add_group_member', {
        p_group_id: group.id,
        p_username: newMemberUsername.trim(),
      })

      if (addError) {
        setError(addError.message)
        return
      }

      const { data: membersData } = await supabase
        .from('group_members')
        .select('id, user_id, role, joined_at, users (username, name, avatar_url)')
        .eq('group_id', group.id)
        .order('joined_at', { ascending: true })

      if (membersData) setMembers(membersData as GroupMember[])

      setSuccess(`${newMemberUsername.trim()} ya es miembro del canal`)
      setNewMemberUsername('')
      setTimeout(() => setSuccess(null), 3000)
    } catch (err) {
      console.error('Error:', err)
      setError('Error al agregar al miembro')
    } finally {
      setSaving(false)
    }
  }

  const handleChangeRole = async (memberId: string, newRole: 'member' | 'moderator' | 'admin') => {
    if (!isCreator) {
      setError('Solo el creador del canal puede cambiar roles')
      return
    }

    setChangingRole(memberId)
    setError(null)
    setSuccess(null)

    try {
      const { error: updateError } = await supabase
        .from('group_members')
        .update({ role: newRole })
        .eq('id', memberId)

      if (updateError) {
        setError('Error al cambiar el rol: ' + updateError.message)
        return
      }

      setMembers(members.map(member => 
        member.id === memberId ? { ...member, role: newRole } : member
      ))
      
      const changedMember = members.find(m => m.id === memberId)
      setSuccess(`Rol de ${changedMember ? getMemberLabel(changedMember) : 'usuario'} actualizado a ${newRole}`)
      
      setTimeout(() => setSuccess(null), 3000)
    } catch (err) {
      console.error('Error:', err)
      setError('Error al cambiar el rol')
    } finally {
      setChangingRole(null)
    }
  }

  const handleRemoveMember = async (memberId: string, memberUserId: string) => {
    const member = members.find(m => m.id === memberId)
    if (!member) return

    if (!isCreator && member.role === 'moderator') {
      setError('Solo el creador del canal puede remover moderadores')
      return
    }

    if (memberUserId === group?.created_by) {
      setError('No puedes remover al creador del canal')
      return
    }

    if (!(await confirmAction(`¿Estás seguro de que quieres remover a ${getMemberLabel(member)} del canal?`))) {
      return
    }

    setRemovingMember(memberId)
    setError(null)
    setSuccess(null)

    try {
      const { error: deleteError } = await supabase
        .from('group_members')
        .delete()
        .eq('id', memberId)

      if (deleteError) {
        setError('Error al remover al miembro: ' + deleteError.message)
        return
      }

      setMembers(members.filter(m => m.id !== memberId))
      setSuccess(`${getMemberLabel(member)} ha sido removido del canal`)
      
      setTimeout(() => setSuccess(null), 3000)
    } catch (err) {
      console.error('Error:', err)
      setError('Error al remover al miembro')
    } finally {
      setRemovingMember(null)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen">
        <div className="container mx-auto px-4 py-8">
          <div className="flex items-center justify-center h-64">
            <div className="text-lg text-muted-foreground">Cargando...</div>
          </div>
        </div>
      </div>
    )
  }

  if (!isAdmin || !group) {
    return null
  }

  return (
    <div className="min-h-screen">
      <div className="container mx-auto px-4 py-8 max-w-4xl">
        {/* Header */}
        <div className="mb-8">
          <Link
            href={`/channel/${slug}`}
            className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-4"
          >
            <ArrowLeft className="w-4 h-4" />
            Volver al canal
          </Link>
          
          <div className="flex items-center gap-4">
            <ChannelIcon channel={group} size={64} />
            <div>
              <h1 className="text-2xl font-bold sm:text-3xl">
                Administrar {group.name}
              </h1>
                <p className="text-muted-foreground mt-1">
                 Gestiona la configuración de tu canal
                </p>
            </div>
          </div>
        </div>

        {/* Alerts */}
        {error && (
          <div className="mb-6 p-4 bg-destructive/10 border border-destructive/30 rounded-lg flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-destructive flex-shrink-0 mt-0.5" />
            <p className="text-sm text-destructive">{error}</p>
          </div>
        )}

        {success && (
          <div className="mb-6 p-4 bg-success/10 border border-success/30 rounded-lg flex items-start gap-3">
            <Check className="w-5 h-5 text-success flex-shrink-0 mt-0.5" />
            <p className="text-sm text-success">{success}</p>
          </div>
        )}

        {/* Tabs */}
        <div className="mb-6 border-b border-border">
          <nav className="no-scrollbar -mb-px flex overflow-x-auto" aria-label="Secciones">
            <button
              onClick={() => setActiveTab('settings')}
              className={`flex-shrink-0 px-3 py-4 text-sm sm:px-6 font-medium border-b-2 transition-colors ${
                activeTab === 'settings'
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground hover:border-input'
              }`}
            >
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4" />
                Ajustes
              </div>
            </button>
            {canManageTags && (
              <button
                onClick={() => setActiveTab('tags')}
                className={`flex-shrink-0 px-3 py-4 text-sm sm:px-6 font-medium border-b-2 transition-colors ${
                  activeTab === 'tags'
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground hover:border-input'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Tag className="w-4 h-4" />
                  Tags
                  <span className="ml-1 hidden rounded-full bg-muted px-2 py-0.5 text-xs sm:inline">
                    {tags.length}/10
                  </span>
                </div>
              </button>
            )}
            {(isCreator || canAddMembers) && (
              <button
                onClick={() => setActiveTab('moderators')}
                className={`flex-shrink-0 px-3 py-4 text-sm sm:px-6 font-medium border-b-2 transition-colors ${
                  activeTab === 'moderators'
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground hover:border-input'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4" />
                  Miembros
                  <span className="ml-1 hidden rounded-full bg-muted px-2 py-0.5 text-xs sm:inline">
                    {members.length}
                  </span>
                </div>
              </button>
            )}
          </nav>
        </div>

        {/* Settings Tab */}
        {activeTab === 'settings' && (
          <div className="bg-card rounded-xl border border-border p-6">
            <div className="flex items-center gap-2 mb-6">
              <Settings className="w-6 h-6 text-primary" />
                <h2 className="text-xl font-semibold text-foreground">
                 Ajustes del canal
                </h2>
            </div>

            <div className="space-y-6">
              {/* Group Name */}
              <div>
                <label className="block text-sm font-medium text-foreground mb-2">
                  Nombre del canal
                </label>
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Nombre del canal"
                  maxLength={100}
                  className="field"
                />
              </div>

              {/* Group Description */}
              <div>
                <label className="block text-sm font-medium text-foreground mb-2">
                  Descripción
                </label>
                <textarea
                  value={groupDescription}
                  onChange={(e) => setGroupDescription(e.target.value)}
                  placeholder="Descripción del canal"
                  maxLength={500}
                  rows={4}
                  className="field resize-none"
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  {groupDescription.length}/500 caracteres
                </p>
              </div>

              {/* Icono del canal */}
              <div>
                <label className="block text-sm font-medium text-foreground mb-2">
                  Icono del canal
                </label>
                <div className="flex items-start gap-4">
                  {/* Preview */}
                  <div className="relative flex-shrink-0">
                    {iconPreview || groupIconUrl ? (
                      <div className="relative w-20 h-20 rounded-xl overflow-hidden">
                        <Image
                          src={iconPreview || groupIconUrl || ''}
                          alt="Icono del canal"
                          fill
                          className="object-cover"
                        />
                        <button
                          type="button"
                          onClick={removeIcon}
                          aria-label="Quitar icono"
                          className="absolute top-1 right-1 z-10 bg-destructive text-white dark:text-background rounded-full p-1 hover:bg-destructive/90 transition-colors"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <div
                        className="w-20 h-20 rounded-xl flex items-center justify-center text-white text-2xl font-bold shadow-lg"
                        style={{ backgroundColor: channelColor({ color: groupColor, slug }) }}
                      >
                        {groupName ? groupName[0].toUpperCase() : 'G'}
                      </div>
                    )}
                  </div>
                  
                  {/* Upload controls */}
                  <div className="relative flex-1">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleIconChange}
                      className="peer sr-only"
                      id="icon-upload"
                    />
                    <label
                      htmlFor="icon-upload"
                      className="btn btn-quiet"
                    >
                      <Upload className="w-4 h-4" />
                      Subir icono
                    </label>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Imagen cuadrada. Hasta 5MB. Se reduce y convierte a WebP.
                    </p>
                  </div>
                </div>
              </div>

              {/* Banner del canal */}
              <div>
                <label className="block text-sm font-medium text-foreground mb-2">
                  Banner del canal
                </label>
                {bannerPreview || groupBannerUrl ? (
                  <div className="relative mb-2">
                    <div className="relative w-full h-32 rounded-xl overflow-hidden">
                      <Image
                        src={bannerPreview || groupBannerUrl || ''}
                        alt="Banner del canal"
                        fill
                        className="object-cover"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={removeBanner}
                      aria-label="Quitar banner"
                      className="absolute top-2 right-2 z-10 bg-destructive text-white dark:text-background rounded-full p-1.5 hover:bg-destructive/90 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : null}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleBannerChange}
                  className="peer sr-only"
                  id="banner-upload"
                />
                <label
                  htmlFor="banner-upload"
                  className="btn btn-quiet"
                >
                  <Upload className="w-4 h-4" />
                  {groupBannerUrl ? 'Cambiar banner' : 'Subir banner'}
                </label>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Imagen horizontal. Hasta 25MB (GIF, 5MB). Se reduce y convierte a WebP.
                  </p>
              </div>

              {/* Color fallback del Icono */}
              <div>
                <label className="block text-sm font-medium text-foreground mb-2">
                  Color del canal
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={groupColor}
                    onChange={(e) => setGroupColor(e.target.value)}
                    className="w-12 h-10 rounded-lg cursor-pointer border border-input"
                  />
                  <input
                    type="text"
                    value={groupColor}
                    onChange={(e) => setGroupColor(e.target.value)}
                    placeholder="#6366f1"
                    maxLength={7}
                    className="px-3 py-2 border border-input rounded-lg bg-card text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary font-mono text-sm w-32"
                  />
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  Se usa en el icono y la portada cuando no subes imágenes.
                </p>
              </div>

              {/* Slug info (read-only) */}
              <div>
                <label className="block text-sm font-medium text-foreground mb-2">
                  Dirección del canal
                </label>
                <div className="flex items-center gap-2 px-4 py-2.5 bg-muted border border-input rounded-lg">
                  <code className="text-sm text-foreground font-mono">
                    {slug}
                  </code>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  No se puede cambiar
                </p>
              </div>

              {/* Post Creation Type */}
              <div>
                <label className="block text-sm font-medium text-foreground mb-2">
                  ¿Quién puede crear posts?
                </label>
                <select
                  value={groupPostCreationType}
                  onChange={(e) => setGroupPostCreationType(e.target.value)}
                  className="field"
                >
                  <option value="anyone">Todos los miembros</option>
                  <option value="moderators_admins">Solo moderadores y admins</option>
                  <option value="admins_only">Solo admins</option>
                </select>
                <p className="mt-1 text-xs text-muted-foreground">
                  Configura quién puede publicar en este canal. Los admins siempre pueden crear posts.
                </p>
              </div>

              {/* Save Button */}
              <div className="flex justify-end pt-4 border-t border-border">
                <button
                  onClick={handleUpdateGroupSettings}
                  disabled={saving}
                  className="btn btn-primary"
                >
                  {saving ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      Guardando...
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      Guardar cambios
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Tags Tab */}
        {activeTab === 'tags' && canManageTags && (
          <div className="bg-card rounded-xl border border-border p-6">
            <div className="flex items-center gap-2 mb-6">
              <Tag className="w-6 h-6 text-primary" />
                <h2 className="text-xl font-semibold text-foreground">
                  Tags del canal
                </h2>
              <span className="ml-auto text-sm text-muted-foreground">
                {tags.length}/10
              </span>
            </div>

            {/* Add Tag Form */}
            <div className="mb-6 p-4 bg-muted rounded-lg border border-border">
              <h3 className="text-sm font-medium text-foreground mb-3">
                Crear nuevo tag
              </h3>
              <div className="flex gap-3">
                <div className="flex-1">
                  <input
                    type="text"
                    value={newTagName}
                    onChange={(e) => setNewTagName(e.target.value)}
                    placeholder="Nombre del tag"
                    maxLength={50}
                    className="field"
                    onKeyPress={(e) => {
                      if (e.key === 'Enter' && !saving) {
                        handleAddTag()
                      }
                    }}
                  />
                </div>
                <div className="relative">
                  <input
                    type="color"
                    value={newTagColor}
                    onChange={(e) => setNewTagColor(e.target.value)}
                    className="w-20 h-10 rounded-lg cursor-pointer border border-input"
                    title="Color del tag"
                  />
                  <Palette className="w-4 h-4 absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 pointer-events-none text-white" />
                </div>
                <button
                  onClick={handleAddTag}
                  disabled={saving || tags.length >= 10 || !newTagName.trim()}
                  className="btn btn-primary"
                >
                  <Plus className="w-4 h-4" />
                  Agregar
                </button>
              </div>
            </div>

            {/* Tags List */}
            {tags.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <Tag className="w-12 h-12 mx-auto mb-3 opacity-50" />
                <p>No hay tags creados todavía</p>
                <p className="text-sm mt-1">Crea el primer tag para tu grupo</p>
              </div>
            ) : (
              <div className="space-y-2">
                {tags.map((tag) => (
                  <div
                    key={tag.id}
                    className="flex items-center gap-3 p-3 bg-muted rounded-lg border border-border hover:border-input transition-colors"
                  >
                    <div
                      className="w-4 h-4 rounded"
                      style={{ backgroundColor: tag.color }}
                    />
                    <span className="flex-1 text-foreground font-medium">
                      {tag.name}
                    </span>
                    <button
                      onClick={() => handleDeleteTag(tag.id)}
                      disabled={deletingTag === tag.id}
                      className="p-2 text-destructive hover:bg-destructive/10 rounded-lg transition-colors disabled:opacity-50"
                      title="Eliminar tag"
                    >
                      {deletingTag === tag.id ? (
                        <LoadingSpinner size="sm" />
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Info */}
            <div className="mt-6 p-4 bg-primary/10 border border-primary/30 rounded-lg">
              <p className="text-sm text-primary">
                <strong>Nota:</strong> Los tags que crees aquí estarán disponibles para que los miembros los usen al crear posts en este grupo. Puedes crear hasta 10 tags personalizados.
              </p>
            </div>
          </div>
        )}

        {/* Members tab: roles are changed only by the creator */}
        {activeTab === 'moderators' && (isCreator || canAddMembers) && (
          <div className="bg-card rounded-xl border border-border p-6">
            <div className="flex items-center gap-2 mb-6">
              <Shield className="w-6 h-6 text-primary" />
              <h2 className="text-xl font-semibold text-foreground">
                Miembros y moderadores
              </h2>
            </div>

            <div className="mb-4 p-4 bg-primary/10 border border-primary/30 rounded-lg">
              <p className="text-sm text-primary">
                <strong>Roles:</strong>
              </p>
              <ul className="text-sm text-primary mt-2 space-y-1 ml-4">
                <li><strong>Miembro:</strong> Puede ver y crear posts en el canal</li>
                <li><strong>Moderador:</strong> Puede gestionar tags y contenido del canal</li>
                <li><strong>Admin:</strong> Tiene todos los permisos excepto cambiar roles (solo el creador puede hacerlo)</li>
              </ul>
            </div>

            {/* Search and Stats Bar */}
            <div className="mb-6 flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
              <div className="relative flex-1 w-full sm:max-w-md">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Buscar por nombre o usuario..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value)
                    setCurrentPage(1) // Reset to first page on search
                  }}
                  className="field pl-10 pr-4"
                />
              </div>
              <div className="text-sm text-muted-foreground">
                {members.length} {members.length === 1 ? 'miembro' : 'miembros'}
              </div>
            </div>

            {canAddMembers && (
              <form onSubmit={handleAddMember} className="flex gap-2">
                <input
                  type="text"
                  aria-label="Nombre de usuario a agregar"
                  placeholder="Agregar por nombre de usuario"
                  value={newMemberUsername}
                  onChange={(e) => setNewMemberUsername(e.target.value)}
                  className="field flex-1"
                />
                <button
                  type="submit"
                  disabled={saving || !newMemberUsername.trim()}
                  className="btn btn-primary"
                >
                  Agregar
                </button>
              </form>
            )}

            {/* Members List with Role Management */}
            <div className="space-y-2">
              {(() => {
                // Filter members based on search query
                const filteredMembers = members.filter(member => {
                  const searchLower = searchQuery.toLowerCase()
                  const username = (member.users.username || '').toLowerCase()
                  const name = (member.users.name || '').toLowerCase()
                  return username.includes(searchLower) || name.includes(searchLower)
                })

                // Calculate pagination
                const totalPages = Math.ceil(filteredMembers.length / membersPerPage)
                const startIndex = (currentPage - 1) * membersPerPage
                const endIndex = startIndex + membersPerPage
                const paginatedMembers = filteredMembers.slice(startIndex, endIndex)

                if (filteredMembers.length === 0) {
                  return (
                    <div className="text-center py-12 text-muted-foreground">
                      {searchQuery ? (
                        <>
                          <Search className="w-12 h-12 mx-auto mb-3 opacity-50" />
                          <p>No se encontraron miembros</p>
                          <p className="text-sm mt-1">Intenta con otro término de búsqueda</p>
                        </>
                      ) : (
                        <>
                          <Users className="w-12 h-12 mx-auto mb-3 opacity-50" />
                          <p>No hay miembros en el canal</p>
                        </>
                      )}
                    </div>
                  )
                }

                return (
                  <>
                    {paginatedMembers.map((member) => {
                      const isGroupCreator = member.user_id === group?.created_by
                      
                      // Get role badge color
                      const getRoleBadge = (role: string) => {
                        switch (role) {
                          case 'admin':
                            return 'bg-destructive/10 text-destructive'
                          case 'moderator':
                            return 'bg-primary/10 text-primary'
                          default:
                            return 'bg-muted text-foreground'
                        }
                      }

                      return (
                        <div
                          key={member.id}
                          className="flex items-center gap-3 p-3 bg-muted rounded-lg border border-border hover:border-input transition-colors"
                        >
                          {/* Avatar */}
                          <div className="flex-shrink-0">
                            <Link href={getPublicProfileHref(member.users.username, member.user_id)}>
                              <MemberAvatar member={member} />
                            </Link>
                          </div>

                          {/* User Info */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <Link
                                href={getPublicProfileHref(member.users.username, member.user_id)}
                                className="text-sm font-medium text-foreground truncate flex items-center gap-2 hover:text-primary transition-colors"
                              >
                                <span>{member.users.name || getMemberLabel(member)}</span>
                                {changingRole === member.id && <LoadingSpinner size="sm" />}
                              </Link>
                              {isGroupCreator && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-up/10 text-up flex-shrink-0">
                                  Creador
                                </span>
                              )}
                              {!isGroupCreator && (
                                <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium flex-shrink-0 ${getRoleBadge(member.role)}`}>
                                  {member.role === 'admin' ? 'Admin' : member.role === 'moderator' ? 'Moderador' : 'Miembro'}
                                </span>
                              )}
                            </div>
                            <Link
                              href={getPublicProfileHref(member.users.username, member.user_id)}
                              className="text-xs text-muted-foreground truncate hover:text-primary transition-colors"
                            >
                              @{getMemberLabel(member)}
                            </Link>
                          </div>

                          {/* Role Selector - Only for non-creators */}
                          {!isGroupCreator && (
                            <div className="flex items-center gap-2 flex-shrink-0">
                              {isCreator && (
                                <select
                                  value={member.role}
                                  onChange={(e) => handleChangeRole(member.id, e.target.value as 'member' | 'moderator' | 'admin')}
                                  disabled={saving}
                                  className="px-3 py-1.5 text-sm border border-input rounded-lg bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-50"
                                >
                                  <option value="member">Miembro</option>
                                  <option value="moderator">Moderador</option>
                                  <option value="admin">Admin</option>
                                </select>
                              )}

                              <button
                                onClick={() => handleRemoveMember(member.id, member.user_id)}
                                disabled={removingMember === member.id}
                                className="p-2 text-destructive hover:bg-destructive/10 rounded-lg transition-colors disabled:opacity-50"
                                title="Remover del canal"
                              >
                                {removingMember === member.id ? (
                                  <LoadingSpinner size="sm" />
                                ) : (
                                  <Trash2 className="w-4 h-4" />
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      )
                    })}

                    {/* Pagination */}
                    {totalPages > 1 && (
                      <div className="flex items-center justify-between pt-4 border-t border-border mt-4">
                        <div className="text-sm text-muted-foreground">
                          Mostrando {startIndex + 1}-{Math.min(endIndex, filteredMembers.length)} de {filteredMembers.length}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                            disabled={currentPage === 1}
                            className="p-2 border border-input rounded-lg bg-card text-foreground hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <span className="text-sm text-foreground min-w-[80px] text-center">
                            Página {currentPage} de {totalPages}
                          </span>
                          <button
                            onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                            disabled={currentPage === totalPages}
                            className="p-2 border border-input rounded-lg bg-card text-foreground hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )
              })()}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
