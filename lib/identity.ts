import { createClient } from '@/lib/supabase/client'

const USER_KEY = 'krillpod_user'

export type LocalUser = { id: string; nickname: string }

export function getLocalUser(): LocalUser | null {
  if (typeof window === 'undefined') return null
  const raw = localStorage.getItem(USER_KEY)
  return raw ? JSON.parse(raw) : null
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
  return { ...user, isReturning: false }
}

export function clearLocalUser() {
  localStorage.removeItem(USER_KEY)
}
