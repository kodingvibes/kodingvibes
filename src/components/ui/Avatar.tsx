import Image from 'next/image'
import { channelColor, readableOn } from '@/lib/channel-color'

export function UserAvatar({ name, src, size = 24 }: { name: string; src?: string | null; size?: number }) {
  if (src) {
    return (
      <Image
        src={src}
        alt=""
        width={size}
        height={size}
        className="flex-shrink-0 rounded-full bg-muted object-cover"
        style={{ width: size, height: size }}
      />
    )
  }
  return (
    <span
      aria-hidden
      className="flex flex-shrink-0 items-center justify-center rounded-full bg-primary/15 font-semibold text-primary"
      style={{ width: size, height: size, fontSize: size * 0.45 }}
    >
      {name.replace(/^@/, '').charAt(0).toUpperCase()}
    </span>
  )
}

interface ChannelIconProps {
  channel: { name: string; slug: string; color?: string | null; icon_url?: string | null }
  size?: number
  className?: string
}

export function ChannelIcon({ channel, size = 28, className = '' }: ChannelIconProps) {
  const color = channelColor(channel)
  const style = { width: size, height: size, borderRadius: size * 0.28 }

  if (channel.icon_url) {
    return (
      <Image
        src={channel.icon_url}
        alt=""
        width={size}
        height={size}
        className={`flex-shrink-0 bg-card object-cover ${className}`}
        style={style}
      />
    )
  }
  return (
    <span
      aria-hidden
      className={`flex flex-shrink-0 items-center justify-center font-bold ${className}`}
      style={{ ...style, backgroundColor: color, color: readableOn(color), fontSize: size * 0.45 }}
    >
      {channel.name.charAt(0).toUpperCase()}
    </span>
  )
}
