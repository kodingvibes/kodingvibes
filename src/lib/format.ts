/** Tiempo relativo en español, igual en servidor y cliente. */
export function timeAgo(dateString: string): string {
  const minutes = Math.floor((Date.now() - new Date(dateString).getTime()) / 60000)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)

  if (days >= 365) return `hace ${plural(Math.floor(days / 365), 'año')}`
  if (days >= 60) return `hace ${plural(Math.floor(days / 30), 'mes', 'meses')}`
  if (days > 0) return `hace ${plural(days, 'día')}`
  if (hours > 0) return `hace ${plural(hours, 'hora')}`
  return 'hace unos minutos'
}

export function plural(count: number, one: string, many: string = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}

/** Texto plano para extractos: sin marcas, encabezados, código ni imágenes. */
export function stripMarkdown(value: string): string {
  // Un título pegado al párrafo se lee como una frase rota; solo se conserva
  // cuando no hay nada más.
  return clean(value.replace(/^\s{0,3}#{1,6}\s.*$/gm, ' ')) || clean(value)
}

function clean(value: string): string {
  return value
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/(\*\*|__|~~|`)/g, '')
    .replace(/(^|\s)[*_](\S[^*_]*)[*_]/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim()
}
