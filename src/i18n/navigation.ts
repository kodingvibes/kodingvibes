import { createNavigation } from 'next-intl/navigation'
import { routing } from './routing'

/**
 * Locale-aware replacements for `next/link` and `next/navigation`. They add the
 * current locale to the href, so links and redirects keep the visitor's
 * language instead of bouncing through the middleware redirect. Pass paths
 * WITHOUT the locale prefix. For `/api/*` and external URLs use a plain `<a>`.
 */
export const { Link, redirect, usePathname, useRouter } = createNavigation(routing)
