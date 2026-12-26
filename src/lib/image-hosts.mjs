/**
 * Hosts externos desde los que se pueden mostrar imágenes. Es .mjs porque
 * next.config.mjs arma con esta lista el img-src de la CSP, y así el aviso del
 * editor y la CSP no se pueden desincronizar.
 *
 * github.com redirige cada imagen al host que la sirve, y la CSP exige permitir
 * ambos: /raw/ va a *.githubusercontent.com y /user-attachments/ al bucket de S3.
 */
export const IMAGE_HOSTS = [
  '*.supabase.co',
  '*.googleusercontent.com',
  'img.youtube.com',
  'i.ytimg.com',
  'github.com',
  '*.githubusercontent.com',
  'github-production-user-asset-6210df.s3.amazonaws.com',
]

/**
 * @param {string} hostname
 * @returns {boolean}
 */
export function isAllowedImageHost(hostname) {
  return IMAGE_HOSTS.some((host) =>
    host.startsWith('*.') ? hostname.endsWith(host.slice(1)) : hostname === host
  )
}
