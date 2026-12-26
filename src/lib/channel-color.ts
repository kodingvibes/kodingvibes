// Color que la base asigna a los canales que no eligieron uno.
const DEFAULT_COLOR = '#6366f1'

const PALETTE = ['#C93F33', '#B0650A', '#2C8048', '#0C7D7D', '#2A66C8', '#7748C9', '#B83A80', '#5C6A24']

/**
 * Color propio de un canal. Los que siguen con el color por defecto reciben uno
 * estable a partir del slug, para que se distingan entre sí.
 */
export function channelColor(channel: { color?: string | null; slug: string }): string {
  if (channel.color && channel.color.toLowerCase() !== DEFAULT_COLOR) return channel.color

  let hash = 0
  for (const char of channel.slug) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return PALETTE[hash % PALETTE.length]
}

/** Blanco o tinta, según cuál se lea mejor sobre el color dado. */
export function readableOn(hex: string): string {
  const match = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!match) return '#ffffff'

  const [r, g, b] = match.slice(1).map((part) => {
    const value = parseInt(part, 16) / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? '#1e1a2b' : '#ffffff'
}
