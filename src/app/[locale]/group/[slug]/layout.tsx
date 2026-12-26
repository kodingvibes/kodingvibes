import type { Metadata } from 'next'

type Props = {
  children: React.ReactNode
  params: Promise<{ locale: string; slug: string }>
}

// /group/[slug] y /channel/[slug] muestran la misma página.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params
  return { alternates: { canonical: `/${locale}/channel/${slug}` } }
}

export default function GroupLayout({ children }: Props) {
  return children
}
