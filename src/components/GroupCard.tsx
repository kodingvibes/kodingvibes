import Image from 'next/image'
import { Link } from '@/i18n/navigation'
import { Lock } from 'lucide-react'
import GroupJoinButton from '@/components/GroupJoinButton'
import { ChannelIcon } from '@/components/ui/Avatar'
import { NavPending } from '@/components/ui/NavPending'
import { channelColor } from '@/lib/channel-color'
import { plural } from '@/lib/format'
import type { Tables } from '@/types/database'

export type Group = Tables<'groups'>

export interface GroupWithMembership extends Group {
  is_member?: boolean
  member_role?: string
  is_creator?: boolean
}

/**
 * Presentational channel card. Deliberately a Server Component: the whole card
 * (banner, name, counts, description and the link to the channel) is part of
 * the initial HTML, so terminal browsers and clients without JavaScript can
 * still list and reach every channel. Only the join/leave button is a client
 * component.
 */
export default function GroupCard({
  group,
}: {
  group: GroupWithMembership
}) {
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl bg-card">
      <div className="relative h-24 overflow-hidden" style={{ backgroundColor: channelColor(group) }}>
        {group.banner_url && (
          <Image src={group.banner_url} alt="" fill sizes="(min-width: 1024px) 33vw, 100vw" className="object-cover" />
        )}
      </div>

      <div className="flex flex-1 flex-col px-5 pb-5">
        <ChannelIcon channel={group} size={56} className="relative -mt-7 ring-4 ring-card" />
        <h3 className="mt-3 text-lg font-semibold leading-snug">
          <Link href={`/channel/${group.slug}`} className="transition-colors after:absolute after:inset-0 group-hover:text-primary">
            {group.name}
            <NavPending />
          </Link>
          {!group.is_public && (
            <Lock className="ml-1.5 inline h-4 w-4 text-muted-foreground" aria-label="Canal privado" />
          )}
        </h3>
        {group.description && (
          <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{group.description}</p>
        )}

        <div className="mt-auto flex min-h-[2.25rem] items-center justify-between gap-3 pt-4">
          <p className="text-sm text-muted-foreground">
            {plural(group.member_count ?? 0, 'miembro')}, {plural(group.post_count ?? 0, 'post')}
          </p>
          <div className="relative z-10">
            <GroupJoinButton
              groupId={group.id}
              groupName={group.name}
              isMember={Boolean(group.is_member)}
              isDefault={group.is_default}
              isCreator={Boolean(group.is_creator)}
            />
          </div>
        </div>
      </div>
    </article>
  )
}
