import { ListMotion } from '@/components/motion/ListMotion'
import { setRequestLocale } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import { Plus } from 'lucide-react'
import GroupCard, { type GroupWithMembership } from '@/components/GroupCard'
import { createClient } from '@/lib/supabase/server'
import { getActiveGroups, type Group } from '@/lib/public-data'

type MembershipRow = { group_id: string; role: string; groups: Group | null }

type Props = {
  params: Promise<{ locale: string }>
}

/**
 * Rendered on the server so the channel list exists in the initial response.
 * As a client component this page bailed out to client-side rendering and
 * shipped an empty body to anything that does not run React.
 *
 * The channel list itself is cached and shared (getActiveGroups); only the
 * per-user memberships are read live, since those genuinely differ per visitor.
 */
export default async function GroupsPage({ params }: Props) {
  const { locale } = await params
  setRequestLocale(locale)

  const groups = await getActiveGroups()

  let myGroups: GroupWithMembership[] = []
  let visibleGroups: GroupWithMembership[] = groups

  // Only reach for the cookie-bound client when there is a session to resolve.
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (user) {
    const { data: memberships } = await supabase
      .from('group_members')
      .select('group_id, role, groups(*)')
      .eq('user_id', user.id)

    const membershipRows = (memberships ?? []) as unknown as MembershipRow[]
    const membershipMap = new Map(membershipRows.map((m) => [m.group_id, m.role]))

    visibleGroups = groups.map((group) => ({
      ...group,
      is_member: membershipMap.has(group.id),
      member_role: membershipMap.get(group.id),
      is_creator: group.created_by === user.id,
    }))

    // From the memberships and not from `visibleGroups`: the shared list is read
    // anonymously, so it never contains private channels.
    myGroups = membershipRows
      .filter((m) => m.groups?.is_active)
      .map((m) => ({ ...m.groups!, is_member: true, member_role: m.role, is_creator: m.groups!.created_by === user.id }))
      .sort((a, b) => (b.post_count ?? 0) - (a.post_count ?? 0))
  }

  // Un canal propio ya aparece arriba.
  const otherGroups = visibleGroups.filter((group) => group.is_public && !group.is_member)

  return (
    <main className="mx-auto max-w-6xl px-4 pb-32 pt-8 sm:px-6 sm:pb-16 lg:px-8 lg:pt-12">
      <header className="mb-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold sm:text-3xl">Canales</h1>
          <p className="mt-2 text-muted-foreground">Únete a los que te interesen o crea el tuyo.</p>
        </div>
        <Link href="/channels/create" className="btn btn-primary self-start sm:self-auto">
          <Plus className="h-4 w-4" />
          Crear canal
        </Link>
      </header>

      {myGroups.length > 0 && (
        <section className="mb-12">
          <h2 className="mb-4 text-xl font-semibold">Tus canales</h2>
          <ListMotion className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {myGroups.map((group) => (
              <GroupCard key={group.id} group={group} />
            ))}
          </ListMotion>
        </section>
      )}

      <section>
        <h2 className="mb-4 text-xl font-semibold">{myGroups.length > 0 ? 'Más canales' : 'Canales públicos'}</h2>
        {otherGroups.length > 0 ? (
          <ListMotion className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {otherGroups.map((group) => (
              <GroupCard key={group.id} group={group} />
            ))}
          </ListMotion>
        ) : (
          <p className="text-muted-foreground">
            {myGroups.length > 0 ? 'Ya estás en todos los canales públicos.' : 'Todavía no hay canales públicos.'}
          </p>
        )}
      </section>
    </main>
  )
}
