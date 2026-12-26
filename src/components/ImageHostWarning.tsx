'use client'

import { Collapse } from './motion/Presence'
import { getBlockedImageHosts } from '@/lib/markdown-images'

/** Avisa al escribir de las imágenes que se verían rotas por venir de un sitio no permitido. */
export default function ImageHostWarning({ content, className = '' }: { content: string; className?: string }) {
  // Sin texto no se toca `window`, así que el render del servidor no llega aquí.
  const hosts = content && typeof window !== 'undefined' ? getBlockedImageHosts(content, window.location.host) : []

  return (
    <div role="status" className={className}>
      <Collapse open={hosts.length > 0}>
        {hosts.length > 0 && (
          <p className="break-words py-2 text-sm text-destructive">
            No se mostrarán las imágenes de {hosts.join(', ')}. Usa enlaces de GitHub, por ejemplo.
          </p>
        )}
      </Collapse>
    </div>
  )
}
