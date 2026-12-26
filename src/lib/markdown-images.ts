import { isAllowedImageHost } from './image-hosts.mjs'

/** URLs de las imágenes `![alt](url)` de un Markdown, sin contar las que están dentro de código. */
export function getMarkdownImageUrls(markdown: string): string[] {
  const withoutCode = markdown
    .replace(/(```|~~~)[\s\S]*?(?:\1|$)/g, '')
    .replace(/`[^`\n]*`/g, '')
  return Array.from(withoutCode.matchAll(/!\[[^\]]*\]\(\s*<?([^\s)>]+)/g), (match) => match[1])
}

/** Hosts de las imágenes externas que la CSP va a bloquear. `ownHost` es el del propio sitio. */
export function getBlockedImageHosts(markdown: string, ownHost: string): string[] {
  const hosts = new Set<string>()
  for (const url of getMarkdownImageUrls(markdown)) {
    // Las rutas relativas son del propio sitio.
    if (!/^(?:https?:)?\/\//i.test(url)) continue
    try {
      const { host, hostname } = new URL(url, 'https://kodingvibes.com')
      if (host !== ownHost && !isAllowedImageHost(hostname)) hosts.add(hostname)
    } catch {
      // URL a medio escribir
    }
  }
  return Array.from(hosts)
}
