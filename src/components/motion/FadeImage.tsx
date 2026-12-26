'use client'

import { useEffect, useRef } from 'react'
import Image, { type ImageProps } from 'next/image'
import { canAnimate } from '@/lib/motion'

/**
 * Imagen que aparece con un fundido al terminar de cargar. Solo se
 * oculta con JavaScript, si aún no ha llegado y si está fuera de la vista: así
 * no desaparece una imagen que ya se estaba pintando.
 */
export function FadeImage(props: ImageProps) {
  const ref = useRef<HTMLImageElement>(null)

  useEffect(() => {
    const image = ref.current
    if (!image || image.complete || !canAnimate()) return
    const box = image.getBoundingClientRect()
    if (box.top < window.innerHeight && box.bottom > 0) return

    image.style.opacity = '0'
    const show = () => {
      image.style.transition = 'opacity 260ms ease-out'
      image.style.opacity = ''
    }
    image.addEventListener('load', show, { once: true })
    image.addEventListener('error', show, { once: true })
    return () => {
      image.removeEventListener('load', show)
      image.removeEventListener('error', show)
      image.style.opacity = ''
    }
  }, [props.src])

  return <Image ref={ref} {...props} alt={props.alt} />
}
