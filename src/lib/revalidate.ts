/**
 * Call after a successful browser-side write so the author sees the change
 * without waiting for the public cache to expire. Never throws: the write is
 * already done, and a failure here only delays the public list.
 */
export async function refreshPublicList(list: 'posts' | 'groups'): Promise<void> {
  try {
    await fetch('/api/revalidate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ list }),
    })
  } catch (error) {
    console.error('Error refreshing public list:', error)
  }
}
