import { gzipSync, gunzipSync } from 'node:zlib'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { cacheLife } from 'next/cache'
import { indexAnswers, pickExamples, type AnswerIndex } from '@/lib/krillion/answer-search'
import type { Answer, SavedAnswer } from '@/lib/types'

// Every answer Krillion accepts for each day's prompts, with its tier, aliases and how
// many players gave it. Krillion only hands this out for the current day, so a day that
// isn't saved is gone. Everything that shows a prompt's answers reads from here.
//
// One gzipped JSON file per prompt in a private Storage bucket (migration 012). It is the
// full answer sheet, so the browser never reads it directly: see /api/answers.
const BUCKET = 'answer-archive'

// Prompt ids look like "2027-01-01:p1".
const pathFor = (promptId: string) => `${promptId.replace(':', '/')}.json.gz`

// Replaces any earlier save, so the day's last run leaves the final list.
export async function saveAnswerList(supabase: SupabaseClient, promptId: string, answers: SavedAnswer[]): Promise<void> {
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(pathFor(promptId), gzipSync(JSON.stringify(answers)), { contentType: 'application/gzip', upsert: true })
  if (error) throw error
}

// Null if that prompt was never saved.
export async function loadAnswerList(supabase: SupabaseClient, promptId: string): Promise<SavedAnswer[] | null> {
  const { data, error } = await supabase.storage.from(BUCKET).download(pathFor(promptId))
  if (error) {
    const { status, statusCode, message } = error as { status?: number; statusCode?: string; message?: string }
    if (status === 404 || statusCode === '404' || /not.?found/i.test(message ?? '')) return null
    throw error
  }
  return JSON.parse(gunzipSync(Buffer.from(await data.arrayBuffer())).toString('utf8'))
}

const serviceClient = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

// The biggest lists take a second or two to download and index, so each server keeps the
// last few it used. That makes every search after the first one quick.
const KEEP = 4
const KEEP_MS = 15 * 60_000 // today's list is saved again through the day
const recent = new Map<string, { at: number; index: Promise<AnswerIndex | null> }>()

export function getAnswerIndex(promptId: string): Promise<AnswerIndex | null> {
  const hit = recent.get(promptId)
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.index

  const index = loadAnswerList(serviceClient(), promptId).then(list => list && indexAnswers(list))
  recent.delete(promptId)
  recent.set(promptId, { at: Date.now(), index })
  if (recent.size > KEEP) recent.delete(recent.keys().next().value!)
  // Don't hold on to a failure or a list that isn't there yet.
  const forget = () => { if (recent.get(promptId)?.index === index) recent.delete(promptId) }
  index.then(i => { if (!i) forget() }, forget)
  return index
}

// A prompt's most popular answers in each tier. `total` is how many can be searched: 0 for
// days before full lists were saved, which only have the examples kept at the time.
// Shared by everyone, so opening a prompt rarely waits on the full list.
export async function getExamples(promptId: string, isToday: boolean): Promise<{ answers: Answer[]; total: number }> {
  'use cache: remote'
  const list = await loadAnswerList(serviceClient(), promptId)
  if (list && !isToday) cacheLife('weeks')
  else cacheLife({ stale: 300, revalidate: 900, expire: 3600 })
  if (list) return { answers: pickExamples(list), total: list.length }

  const { data, error } = await serviceClient().from('prompts').select('answers').eq('id', promptId).maybeSingle()
  if (error) throw error
  // Older rows hold a popularity guess at the tier that is often wrong, so skip those.
  return { answers: ((data?.answers ?? []) as Answer[]).filter(a => a.verified), total: 0 }
}
