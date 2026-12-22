import posthog from 'posthog-js'
import { createClient } from '@/lib/supabase/client'

const USER_KEY = 'krillpod_user'

export type LocalUser = { id: string; nickname: string }

// Ties PostHog to the app's stable users.id (never the nickname, which is
// user-entered and mutable). The nickname is sent as a person property only.
// Skips the call when this id is already the identified distinct id.
function identifyUser(user: LocalUser) {
  if (typeof window === 'undefined' || !user.id) return
  if (posthog.get_distinct_id() === user.id) return
  posthog.identify(user.id, { nickname: user.nickname })
}

export function getLocalUser(): LocalUser | null {
  if (typeof window === 'undefined') return null
  const raw = localStorage.getItem(USER_KEY)
  return raw ? JSON.parse(raw) : null
}

// Validates the stored user ID against Supabase.
// If the ID was deleted (e.g. after a user merge), re-syncs by nickname.
// Call this on every page mount before trusting getLocalUser().
export async function syncLocalUser(): Promise<LocalUser | null> {
  const local = getLocalUser()
  if (!local) return null

  const supabase = createClient()

  const { data: byId } = await supabase
    .from('users')
    .select('id, nickname')
    .eq('id', local.id)
    .maybeSingle()

  if (byId) {
    const user = { id: byId.id, nickname: byId.nickname }
    localStorage.setItem(USER_KEY, JSON.stringify(user))
    identifyUser(user)
    return user
  }

  // Stored ID no longer exists — find the canonical user by nickname
  const { data: byNick } = await supabase
    .from('users')
    .select('id, nickname')
    .ilike('nickname', local.nickname)
    .maybeSingle()

  if (byNick) {
    const user = { id: byNick.id, nickname: byNick.nickname }
    localStorage.setItem(USER_KEY, JSON.stringify(user))
    identifyUser(user)
    return user
  }

  // User is gone entirely — clear and force re-login
  clearLocalUser()
  return null
}

export async function createUser(nickname: string): Promise<LocalUser & { isReturning: boolean }> {
  const supabase = createClient()

  // Look up existing user by nickname (case-insensitive)
  const { data: existing } = await supabase
    .from('users')
    .select('id, nickname')
    .ilike('nickname', nickname.trim())
    .maybeSingle()

  if (existing) {
    const user = { id: existing.id, nickname: existing.nickname }
    localStorage.setItem(USER_KEY, JSON.stringify(user))
    identifyUser(user)
    return { ...user, isReturning: true }
  }

  const { data, error } = await supabase
    .from('users')
    .insert({ nickname: nickname.trim() })
    .select()
    .single()

  if (error) throw error

  const user = { id: data.id, nickname: data.nickname }
  localStorage.setItem(USER_KEY, JSON.stringify(user))
  identifyUser(user)
  return { ...user, isReturning: false }
}

export function clearLocalUser() {
  localStorage.removeItem(USER_KEY)
  // Only reset when leaving an identified session, so an anonymous visitor keeps their anonymous id.
  if (typeof window !== 'undefined' && posthog.get_property('$user_state') === 'identified') {
    posthog.reset()
  }
}
