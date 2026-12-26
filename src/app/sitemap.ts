import { MetadataRoute } from 'next'

export const revalidate = 3600

// El contenido es el mismo texto en español en todos los idiomas.
const BASE_URL = 'https://www.kodingvibes.com/es'

const PAGE_SIZE = 1000
// Un sitemap admite 50.000 URLs como máximo.
const MAX_POSTS = 45000

interface PostRow {
  id: string
  updated_at: string | null
}

interface GroupRow {
  slug: string
  updated_at: string | null
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: BASE_URL, changeFrequency: 'daily', priority: 1 },
    { url: `${BASE_URL}/channels`, changeFrequency: 'daily', priority: 0.7 },
  ]

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseAnonKey || !supabaseUrl.startsWith('http')) {
    return staticRoutes
  }

  const fetchRows = async <T>(query: string): Promise<T[]> => {
    const response = await fetch(`${supabaseUrl}/rest/v1/${query}`, {
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${supabaseAnonKey}`,
      },
      next: { revalidate },
    })
    if (!response.ok) throw new Error(`Supabase respondió ${response.status}`)
    return response.json()
  }

  const dynamicRoutes: MetadataRoute.Sitemap = []

  try {
    const groups = await fetchRows<GroupRow>(
      `groups?select=slug,updated_at&is_active=eq.true&is_public=eq.true&order=post_count.desc&limit=${PAGE_SIZE}`
    )
    for (const group of groups) {
      dynamicRoutes.push({
        url: `${BASE_URL}/channel/${group.slug}`,
        lastModified: group.updated_at ? new Date(group.updated_at) : undefined,
        changeFrequency: 'daily',
        priority: 0.6,
      })
    }

    for (let offset = 0; offset < MAX_POSTS; offset += PAGE_SIZE) {
      const posts = await fetchRows<PostRow>(
        `posts?select=id,updated_at&is_deleted=eq.false&status=eq.published&order=created_at.desc,id.desc&limit=${PAGE_SIZE}&offset=${offset}`
      )
      for (const post of posts) {
        dynamicRoutes.push({
          url: `${BASE_URL}/post/${post.id}`,
          lastModified: post.updated_at ? new Date(post.updated_at) : undefined,
          changeFrequency: 'weekly',
          priority: 0.8,
        })
      }
      if (posts.length < PAGE_SIZE) break
    }
  } catch (error) {
    console.error('Error generating sitemap:', error)
  }

  return [...staticRoutes, ...dynamicRoutes]
}
