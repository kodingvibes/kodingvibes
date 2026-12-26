import { Link } from '@/i18n/navigation'
import { NavPending } from './ui/NavPending'
import type { FeedSort } from '@/lib/public-data'

const OPTIONS: { value: FeedSort; label: string }[] = [
  { value: 'recent', label: 'Recientes' },
  { value: 'popular', label: 'Populares' },
]

interface SortTabsProps {
  sort: FeedSort
  /** Con `hrefFor` el orden vive en la URL; con `onChange`, en el estado. */
  hrefFor?: (sort: FeedSort) => string
  onChange?: (sort: FeedSort) => void
}

export default function SortTabs({ sort, hrefFor, onChange }: SortTabsProps) {
  const tabClass = (active: boolean) =>
    `relative z-10 flex h-9 w-28 items-center justify-center text-sm font-semibold transition-colors ${
      active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
    }`

  return (
    <div role="group" aria-label="Orden" className="relative inline-flex flex-shrink-0 self-start rounded-lg sm:self-auto bg-muted p-1">
      {/* La pastilla se desliza al cambiar de orden. */}
      <span
        aria-hidden
        className="absolute bottom-1 left-1 top-1 w-28 rounded-md bg-card shadow-sm transition-transform duration-300"
        style={{
          transform: sort === 'popular' ? 'translateX(100%)' : 'none',
          transitionTimingFunction: 'var(--ease-out)',
        }}
      />
      {OPTIONS.map(({ value, label }) =>
        hrefFor ? (
          <Link
            key={value}
            href={hrefFor(value)}
            scroll={false}
            aria-current={sort === value ? 'true' : undefined}
            className={tabClass(sort === value)}
          >
            {label}
            <NavPending />
          </Link>
        ) : (
          <button
            key={value}
            type="button"
            onClick={() => onChange?.(value)}
            aria-pressed={sort === value}
            className={tabClass(sort === value)}
          >
            {label}
          </button>
        )
      )}
    </div>
  )
}
