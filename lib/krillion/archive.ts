import { gzipSync, gunzipSync } from 'node:zlib'
import type { SupabaseClient } from '@supabase/supabase-js'

// A private Supabase Storage bucket holding the full answer list Krillion returns for
// each day's prompts — every answer, alias, tier, score and quip. The crons already
// download this list to pick recap examples, then throw most of it away; here we keep
// the whole thing so past days can be scored and "did you mean" rebuilt locally.
//
// Storage, not Postgres: a single day is ~225k answers / ~1.1M alias keys (tens of MB
// raw), and prompts.answers is read by the browser, which would leak the full answer
// sheet. This bucket is private (no anon policy); only the service-role crons touch it.
export const ANSWER_ARCHIVE_BUCKET = 'answer-archive'

// One object per prompt per day, e.g. "2027-01-01/p1.json.gz". Gzipped JSON.
export function answerArchivePath(date: string, promptId: string): string {
  return `${date}/${promptId}.json.gz`
}

// Store the full list for one prompt. Overwrites any earlier save for the day, so a
// later cron run (the 11:50pm ET one catches the near-final list) keeps the freshest
// copy. Returns the stored byte count. Throws on failure — callers treat it as
// best-effort and keep the run going.
export async function saveFullAnswers(
  supabase: SupabaseClient,
  date: string,
  promptId: string,
  answers: unknown[],
): Promise<number> {
  const body = gzipSync(Buffer.from(JSON.stringify(answers)))
  const { error } = await supabase.storage
    .from(ANSWER_ARCHIVE_BUCKET)
    .upload(answerArchivePath(date, promptId), body, {
      contentType: 'application/gzip',
      upsert: true,
    })
  if (error) throw error
  return body.byteLength
}

// Read back a saved list. Returns null when nothing is stored for that day/prompt (an
// unsaved past day, before this archive existed). Throws on a real download/parse error.
export async function loadFullAnswers(
  supabase: SupabaseClient,
  date: string,
  promptId: string,
): Promise<unknown[] | null> {
  const { data, error } = await supabase.storage
    .from(ANSWER_ARCHIVE_BUCKET)
    .download(answerArchivePath(date, promptId))
  if (error) {
    // supabase-js surfaces a missing object as an error; treat that as "not saved".
    if (isNotFound(error)) return null
    throw error
  }
  const gz = Buffer.from(await data.arrayBuffer())
  return JSON.parse(gunzipSync(gz).toString('utf8'))
}

function isNotFound(error: unknown): boolean {
  const msg = (error as { message?: string })?.message?.toLowerCase() ?? ''
  const status = (error as { statusCode?: string | number })?.statusCode
  return msg.includes('not found') || msg.includes('does not exist') || status === 404 || status === '404'
}
