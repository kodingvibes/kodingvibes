import { NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { GROUPS_CACHE_TAG, POSTS_CACHE_TAG } from '@/lib/public-data'

const TAGS: Record<string, string> = {
  posts: POSTS_CACHE_TAG,
  groups: GROUPS_CACHE_TAG,
}

/**
 * Drops a cached public list after a write made from the browser. See
 * `refreshPublicList` in src/lib/revalidate.ts.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { list?: unknown } | null
  const list = body?.list
  if (typeof list !== 'string' || !Object.hasOwn(TAGS, list)) {
    return NextResponse.json({ error: 'Lista no válida' }, { status: 400 })
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }

  // Caduca al momento: con el perfil 'max' el autor aún vería la lista anterior.
  revalidateTag(TAGS[list], { expire: 0 })
  return NextResponse.json({ ok: true })
}
