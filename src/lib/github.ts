const GITHUB_BLOB_URL = /^https?:\/\/(?:www\.)?github\.com\/([^/?#]+\/[^/?#]+)\/blob\/([^?#]+)/i

/**
 * El enlace que se copia al ver una imagen en GitHub (`/blob/`) abre una página
 * HTML, no la imagen. Lo pasa a `/raw/`; cualquier otra URL queda igual.
 */
export function toGitHubRawUrl(url: string): string {
  const match = GITHUB_BLOB_URL.exec(url)
  return match ? `https://github.com/${match[1]}/raw/${match[2]}` : url
}
