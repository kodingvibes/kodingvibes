import { NextResponse, type NextRequest } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { routing } from './i18n/routing'

const rateLimitMap = new Map<string, { count: number; resetTime: number }>()

// Cuenta también los prefetch de next/link, que Next no deja distinguir aquí.
const RATE_LIMIT_MAX = 300
const RATE_LIMIT_WINDOW = 60000
const RATE_LIMIT_MAX_ENTRIES = 5000
const SESSION_REFRESH_TIMEOUT = 3000

function checkRateLimit(ip: string): boolean {
  const now = Date.now()
  const record = rateLimitMap.get(ip)
  
  if (!record || now > record.resetTime) {
    // Se borra antes de insertar para que el orden del Map siga el de
    // expiración: así las entradas más antiguas quedan siempre al principio.
    rateLimitMap.delete(ip)
    for (const [oldIp, old] of rateLimitMap) {
      if (now <= old.resetTime && rateLimitMap.size < RATE_LIMIT_MAX_ENTRIES) break
      rateLimitMap.delete(oldIp)
    }
    rateLimitMap.set(ip, { count: 1, resetTime: now + RATE_LIMIT_WINDOW })
    return true
  }
  
  if (record.count >= RATE_LIMIT_MAX) {
    return false
  }
  
  record.count++
  return true
}

function getLocaleFromRequest(request: NextRequest): string {
  const cookieLocale = request.cookies.get('NEXT_LOCALE')?.value;
  if (cookieLocale && routing.locales.includes(cookieLocale as 'es' | 'en' | 'de' | 'fr' | 'it' | 'pt' | 'ru' | 'zh' | 'ja')) {
    return cookieLocale;
  }

  const acceptLanguage = request.headers.get('accept-language');
  if (acceptLanguage) {
    const preferredLocales = acceptLanguage
      .split(',')
      .map(lang => {
        const [locale, priority] = lang.trim().split(';q=');
        return {
          locale: locale.split('-')[0].toLowerCase(),
          priority: priority ? parseFloat(priority) : 1
        };
      })
      .sort((a, b) => b.priority - a.priority);

    for (const { locale } of preferredLocales) {
      if (routing.locales.includes(locale as 'es' | 'en' | 'de' | 'fr' | 'it' | 'pt' | 'ru' | 'zh' | 'ja')) {
        return locale;
      }
    }
  }

  return routing.defaultLocale;
}

/**
 * Los Server Components no pueden escribir cookies, así que un token rotado
 * durante el render se perdería. getSession() lee la cookie en local y solo
 * llama a Supabase si el token está a punto de caducar. Actualiza las cookies
 * de la petición y devuelve una función que las copia a la respuesta.
 */
async function refreshSession(request: NextRequest): Promise<(response: NextResponse) => NextResponse> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const pending: Parameters<NextResponse['cookies']['set']>[] = []

  const hasSession = request.cookies.getAll().some(({ name }) => /^sb-.+-auth-token(\.\d+)?$/.test(name))

  if (hasSession && url?.startsWith('http') && anonKey) {
    try {
      const supabase = createServerClient(url, anonKey, {
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) => {
              request.cookies.set(name, value)
              pending.push([name, value, options])
            })
          },
        },
      })
      await Promise.race([
        supabase.auth.getSession(),
        new Promise((resolve) => setTimeout(resolve, SESSION_REFRESH_TIMEOUT)),
      ])
    } catch (error) {
      console.error('Error refreshing session in middleware:', error)
    }
  }

  return (response) => {
    pending.forEach((cookie) => response.cookies.set(...cookie))
    return response
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname.includes('.') ||
    pathname === '/favicon.ico'
  ) {
    return NextResponse.next({
      request: {
        headers: request.headers,
      },
    });
  }

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'

  if (!checkRateLimit(ip)) {
    return new NextResponse('Too Many Requests', {
      status: 429,
      headers: {
        'Retry-After': '60'
      }
    })
  }

  if (pathname === '/auth/callback') {
    return NextResponse.next({
      request: {
        headers: request.headers,
      },
    });
  }

  const pathnameHasLocale = routing.locales.some(
    (locale) => pathname.startsWith(`/${locale}/`) || pathname === `/${locale}`
  );

  const withSessionCookies = await refreshSession(request)

  if (pathnameHasLocale) {
    return withSessionCookies(NextResponse.next({
      request: {
        headers: request.headers,
      },
    }));
  }

  const locale = getLocaleFromRequest(request);
  
  const redirectUrl = request.nextUrl.clone()
  redirectUrl.pathname = `/${locale}${pathname}`

  const response = NextResponse.redirect(redirectUrl);

  response.cookies.set('NEXT_LOCALE', locale, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax'
  });

  return withSessionCookies(response);
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|api|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
