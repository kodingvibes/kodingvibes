'use client'

import { Presence } from '@/components/motion/Presence'
import { createClient } from '@/lib/supabase/client'
import { User } from '@supabase/supabase-js'
import { Link, usePathname, useRouter } from '@/i18n/navigation'
import { useCallback, useEffect, useState, useRef } from 'react'
import { Plus, Sun, Moon, LogOut, Settings, Hash, Crown, Menu, X, FileText, MessageCircle, User as UserIcon } from 'lucide-react'
import { Pending } from '@/components/motion/Pending'
import { toast } from '@/lib/feedback'
import { lockScroll } from '@/lib/scroll-lock'
import { useTheme } from '@/providers/theme-provider'
import { LogoFull } from '@/components/icons/Logo'
import { NotificationBell } from '@/components/NotificationBell'
import { ChannelIcon, UserAvatar } from '@/components/ui/Avatar'
import { Dialog } from '@/components/ui/Dialog'
import { unsubscribeFromPushNotifications } from '@/lib/push-notifications'
import { useTranslations } from 'next-intl'

interface ChannelInfo {
  id: string
  name: string
  slug: string
  color: string | null
  role: string
  icon_url: string | null
}

interface GroupMembership {
  role: string
  groups: {
    id: string
    name: string
    slug: string
    color: string | null
    icon_url: string | null
  } | null
}

const READING_PAGES = /^\/($|channels$|post\/[^/]+$)/

export default function Header() {
  const t = useTranslations('nav')
  const tCommon = useTranslations('common')
  const router = useRouter()
  const pathname = usePathname()

  // Read the query string on the client only. Using next/navigation's
  // useSearchParams() here would opt the whole page tree out of server
  // rendering (Suspense bailout), leaving clients without JS — and users
  // without JS at all, e.g. terminal browsers — with an empty document.
  const [authRequired, setAuthRequired] = useState(false)
  const [showAuthModal, setShowAuthModal] = useState(false)
  const [authForChat, setAuthForChat] = useState(false)
  
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const [loggingIn, setLoggingIn] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [profileAvatarUrl, setProfileAvatarUrl] = useState<string | null>(null)
  const [userChannels, setUserChannels] = useState<ChannelInfo[]>([])
  const userMenuRef = useRef<HTMLDivElement>(null)
  const mobileMenuRef = useRef<HTMLDivElement>(null)
  const supabase = createClient()
  const { theme, toggleTheme } = useTheme()

  useEffect(() => {
    setMounted(true)

    const params = new URLSearchParams(window.location.search)
    setAuthRequired(params.get('auth_required') === '1')
    setAuthForChat(params.get('auth_required') === '1')

    // Any component can ask for the login modal, e.g. "Unirse" while logged
    // out. The modal is also set here so it reopens after being dismissed.
    const requestAuth = () => {
      setAuthForChat(false)
      setAuthRequired(true)
      setShowAuthModal(true)
    }
    window.addEventListener('kv:auth-required', requestAuth)
    return () => window.removeEventListener('kv:auth-required', requestAuth)
  }, [])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false)
      }
      if (mobileMenuRef.current && !mobileMenuRef.current.contains(event.target as Node)) {
        setIsMobileMenuOpen(false)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setIsMenuOpen(false)
      setIsMobileMenuOpen(false)
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  // Bumped to reload the channel menu after a channel is created.
  const [channelsVersion, setChannelsVersion] = useState(0)

  useEffect(() => {
    const reload = () => setChannelsVersion((version) => version + 1)
    window.addEventListener('kv:channels-changed', reload)
    return () => window.removeEventListener('kv:channels-changed', reload)
  }, [])

  useEffect(() => {
    const getUser = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      setUser(user)
      
      if (user) {
        const metadataAvatar =
          typeof user.user_metadata?.avatar_url === 'string' && user.user_metadata.avatar_url.trim().length > 0
            ? user.user_metadata.avatar_url.trim()
            : null

        const [{ data: userData }, { data: memberships }] = await Promise.all([
          supabase
            .from('users')
            .select('is_admin, avatar_url')
            .eq('id', user.id)
            .single(),
          supabase
            .from('group_members')
            .select(`
              role,
              groups (
                id,
                name,
                slug,
                color,
                icon_url
              )
            `)
            .eq('user_id', user.id)
            .in('role', ['owner', 'admin', 'moderator', 'mod']),
        ])

        setIsAdmin(userData?.is_admin || false)
        setProfileAvatarUrl(userData?.avatar_url || metadataAvatar)

        if (memberships) {
          const channels: ChannelInfo[] = memberships
            .filter((m: GroupMembership) => m.groups)
            .map((m: GroupMembership) => ({
              id: m.groups!.id,
              name: m.groups!.name,
              slug: m.groups!.slug,
              color: m.groups!.color,
              role: m.role,
              icon_url: m.groups!.icon_url
            }))
          setUserChannels(channels)
        }
      }
      else {
        setProfileAvatarUrl(null)
      }
      
      setLoading(false)
    }
    getUser()

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      if (!session?.user) {
        setIsAdmin(false)
        setUserChannels([])
        setProfileAvatarUrl(null)
      }
    })

    return () => subscription.unsubscribe()
  }, [supabase, channelsVersion])

  const handleLogin = async () => {
    const baseUrl = window.location.origin.replace(/\/$/, '')
    const { pathname, search } = window.location
    const requestedNext = new URLSearchParams(search).get('next')
    let next = pathname + search
    if (requestedNext?.startsWith('/') && !requestedNext.startsWith('//')) {
      next = requestedNext
    } else if (pathname.includes('/auth/auth-code-error')) {
      next = '/'
    }
    // Left behind by older versions, which sent every later login to the chat.
    localStorage.removeItem('late_redirect')
    const redirectTo = `${baseUrl}/auth/callback?next=${encodeURIComponent(next)}`
    
    // El diálogo sigue abierto, en espera, hasta que el navegador sale a Google.
    setLoggingIn(true)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
      },
    })
    if (error) {
      setLoggingIn(false)
      toast.error('No se pudo abrir el acceso con Google')
    }
  }

  // Show auth modal when user lands here with ?auth_required=1
  // and isn't already logged in
  useEffect(() => {
    // Hasta saber si hay sesión no se abre, o parpadearía a quien ya entró.
    if (!mounted || loading) return
    if (authRequired && !user) {
      setShowAuthModal(true)
    } else {
      setShowAuthModal(false)
    }
  }, [authRequired, user, mounted, loading])

  // Al volver atrás desde Google la página puede seguir viva.
  useEffect(() => {
    const reset = () => setLoggingIn(false)
    window.addEventListener('pageshow', reset)
    return () => window.removeEventListener('pageshow', reset)
  }, [])

  useEffect(() => {
    if (!isMobileMenuOpen) return
    mobileMenuRef.current?.querySelector('button')?.focus()
    const unlock = lockScroll()
    // Al girar la pantalla el panel puede dejar de mostrarse estando abierto.
    const handleResize = () => {
      if (window.innerWidth >= 768) setIsMobileMenuOpen(false)
    }
    window.addEventListener('resize', handleResize)
    return () => {
      window.removeEventListener('resize', handleResize)
      unlock()
    }
  }, [isMobileMenuOpen])

  const handleLogout = async () => {
    setLoggingOut(true)
    // Needs the session, so it runs before signOut(). Never block the logout.
    await Promise.race([
      unsubscribeFromPushNotifications().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ])
    await supabase.auth.signOut()
    setLoggingOut(false)
    setIsMenuOpen(false)
    setIsMobileMenuOpen(false)
    // Clear late.kodingvibes.com IRC session by hitting its URL with a
    // logout hint. The IRC SPA detects this param and wipes its
    // localStorage before the auth check runs.
    const lateIrcUrl = 'https://late.kodingvibes.com/irc?logout=1'
    // Use a hidden iframe to clear the IRC localStorage without leaving
    // kodingvibes (no full navigation away from the current page).
    const iframe = document.createElement('iframe')
    iframe.src = lateIrcUrl
    iframe.style.display = 'none'
    // Short grace after load: the SPA clears its storage once it has booted.
    iframe.onload = () => setTimeout(() => iframe.remove(), 1000)
    setTimeout(() => iframe.remove(), 10000)
    document.body.appendChild(iframe)
    router.refresh()
  }

  const closeMenus = useCallback(() => {
    setIsMenuOpen(false)
    setIsMobileMenuOpen(false)
  }, [])

  const accountMenu = user && (
    <>
      <p className="truncate px-3 pb-2 pt-1.5 text-sm text-muted-foreground">{user.email}</p>

      {userChannels.length > 0 && (
        <div className="mb-1.5 border-y border-border py-1.5">
          <p className="px-3 py-1 text-sm font-semibold">{t('myChannels')}</p>
          {userChannels.map((channel) => (
            <Link key={channel.id} href={`/channel/${channel.slug}`} onClick={closeMenus} className="menu-item">
              <ChannelIcon channel={channel} size={24} />
              <span className="truncate">{channel.name}</span>
            </Link>
          ))}
        </div>
      )}

      <Link href="/profile" onClick={closeMenus} className="menu-item">
        <Settings className="h-4 w-4" />
        {t('profile')}
      </Link>
      <Link href="/drafts" onClick={closeMenus} className="menu-item">
        <FileText className="h-4 w-4" />
        {t('drafts')}
      </Link>
      {/* Not a Link: prefetching this route would mint a token. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/api/sso/irc-token" onClick={closeMenus} className="menu-item">
        <MessageCircle className="h-4 w-4" />
        Chat
      </a>
      {isAdmin && (
        <Link href="/admin/group-requests" onClick={closeMenus} className="menu-item">
          <Crown className="h-4 w-4" />
          {t('adminRequests')}
        </Link>
      )}
      <button onClick={handleLogout} disabled={loggingOut} className="menu-item">
        {loggingOut ? <span aria-hidden className="spinner" /> : <LogOut className="h-4 w-4" />}
        {t('logout')}
      </button>
    </>
  )

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-border bg-background">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:px-6 lg:px-8">
          <button
            onClick={() => setIsMobileMenuOpen(true)}
            className="icon-btn -ml-2 flex-shrink-0 md:hidden"
            aria-label="Abrir menú"
            aria-expanded={isMobileMenuOpen}
          >
            <Menu className="h-5 w-5" />
          </button>

          <Link href="/" className="rounded-lg transition-opacity active:opacity-70">
            <LogoFull className="text-foreground" size={28} />
          </Link>

          <nav className="ml-6 hidden md:block">
            <Link
              href="/channels"
              className="rounded-lg px-3 py-2 text-sm font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground active:scale-95"
            >
              {t('groups')}
            </Link>
          </nav>

          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            {user && <div className="fade-in"><NotificationBell /></div>}

            {user && (
              <Link href="/submit" className="fade-in btn btn-primary hidden sm:inline-flex">
                <Plus className="h-4 w-4" />
                {t('submit')}
              </Link>
            )}

            {loading ? (
              <div className="skeleton h-10 w-10" />
            ) : user ? (
              <div className="fade-in relative hidden md:block" ref={userMenuRef}>
                <button
                  onClick={() => setIsMenuOpen(!isMenuOpen)}
                  aria-label={t('profile')}
                  aria-expanded={isMenuOpen}
                  className="icon-btn"
                >
                  <UserAvatar name={user.email ?? 'U'} src={profileAvatarUrl} size={32} />
                </button>
                <Presence>{isMenuOpen && (
                  <div className="menu absolute right-0 mt-2 max-h-[80vh] w-64 overflow-y-auto">{accountMenu}</div>
                )}</Presence>
              </div>
            ) : (
              <button onClick={handleLogin} aria-label={t('login')} disabled={loggingIn} className="fade-in btn btn-primary px-3 sm:px-4">
                <Pending on={loggingIn}>
                  <UserIcon className="h-4 w-4 sm:hidden" aria-hidden />
                  <span className="hidden sm:inline">{t('login')}</span>
                </Pending>
              </button>
            )}

            {/* El último: lo que llega con la sesión entra a su izquierda y no lo mueve. */}
            <button
              onClick={(event) => toggleTheme(event.currentTarget)}
              className="icon-btn"
              aria-label={mounted && theme === 'dark' ? t('toggleLight') : t('toggleDark')}
            >
              <span aria-hidden className="theme-icon">
                <Moon className="h-5 w-5" />
                <Sun className="h-5 w-5" />
              </span>
            </button>
          </div>
        </div>
      </header>

      <Presence>{isMobileMenuOpen && (
        <div className="fade-in fixed inset-0 z-[100] bg-black/50 md:hidden" onClick={closeMenus} aria-hidden />
      )}</Presence>

      {/* `invisible` saca del orden de tabulación los enlaces del panel cerrado. */}
      <div
        ref={mobileMenuRef}
        className={`fixed left-0 top-0 z-[101] flex h-full w-72 flex-col bg-card duration-300 md:hidden ${
          // Al abrir, visible desde el principio: si no, el botón no admite el foco.
          isMobileMenuOpen
            ? 'visible translate-x-0 transition-transform'
            : 'invisible -translate-x-full transition-[transform,visibility]'
        }`}
        style={{ transitionTimingFunction: 'var(--ease-out)' }}
      >
        <div className="flex h-16 flex-shrink-0 items-center justify-between border-b border-border pl-4 pr-2">
          <LogoFull className="text-foreground" size={28} />
          <button onClick={closeMenus} className="icon-btn" aria-label={tCommon('backToMenu')}>
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain p-3 [&_.menu-item]:py-3 [&_.menu-item]:text-base">
          <Link href="/channels" onClick={closeMenus} className="menu-item mb-1.5">
            <Hash className="h-4 w-4" />
            {t('groups')}
          </Link>
          {accountMenu}
        </div>
      </div>

      {/* Solo donde se lee: en los formularios taparía campos, y cada canal ya
          tiene su propio botón, que publica en él. */}
      <Presence>{user && READING_PAGES.test(pathname) && (
        <Link
          href="/submit"
          className="fade-in btn btn-primary fixed bottom-5 right-5 z-40 h-14 w-14 rounded-2xl p-0 shadow-xl sm:hidden"
          aria-label={t('createPost')}
        >
          <Plus className="h-7 w-7" />
        </Link>
      )}</Presence>

      <Presence>{showAuthModal && (
        <Dialog
          title={authForChat ? 'Inicia sesión para chatear' : 'Inicia sesión para continuar'}
          onClose={() => setShowAuthModal(false)}
        >
          <p className="mt-2 text-sm text-muted-foreground">
            Entras con tu cuenta de Google y vuelves a esta misma página.
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <button onClick={() => setShowAuthModal(false)} className="btn btn-outline">
              Cancelar
            </button>
            <button onClick={handleLogin} disabled={loggingIn} className="btn btn-primary">
              <Pending on={loggingIn}>Iniciar sesión</Pending>
            </button>
          </div>
        </Dialog>
      )}</Presence>
    </>
  )
}
