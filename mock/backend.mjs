// In-memory stand-ins for the two services Krillpod talks to: its Supabase database
// (just the REST features the app uses) and Krillion's API. Restarting wipes it.
import { randomUUID } from 'node:crypto'
import { distance } from 'fastest-levenshtein'
import { MATES, POD, PROMPTS, STRANGERS, TIERS } from './data.mjs'

const DAY = 86400000
const PAST_DAYS = 5
const ROUNDS = 7

// Same rule as lib/game-date.ts: the day turns over at 05:00 UTC.
const gameDate = (daysAgo = 0) => new Date(Date.now() - 5 * 3600000 - daysAgo * DAY).toISOString().slice(0, 10)
const points = tier => (tier === 'deepcut' ? 85 : TIERS[tier])
// A steady pseudo-random number in 0..1 for a string, so the pod's answers don't change between runs.
function roll(text) {
  let h = 2166136261
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  h = Math.imul(h ^ (h >>> 15), 2246822507)
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32
}

const db = { users: [], groups: [], group_members: [], prompts: [], submissions: [], score_curves: [] }
const KEYS = { users: ['id'], groups: ['id'], group_members: ['group_id', 'user_id'], prompts: ['id'], submissions: ['user_id', 'prompt_date', 'round'], score_curves: ['prompt_date'] }

const pod = { id: randomUUID(), name: POD.name, invite_code: POD.code, owner_id: null }
db.groups.push(pod)
const mates = MATES.map(m => ({ ...m, id: randomUUID() }))
for (const { id, nickname } of mates) {
  db.users.push({ id, nickname })
  db.group_members.push({ group_id: pod.id, user_id: id })
}

const strangers = STRANGERS.map(s => ({ ...s, id: randomUUID() }))
for (const { id, nickname, is_test = false } of strangers) db.users.push({ id, nickname, is_test })

const promptsFor = date => Array.from({ length: ROUNDS }, (_, i) => PROMPTS[(Math.floor(Date.parse(date) / DAY) * 3 + i) % PROMPTS.length])
const CURVE = Array.from({ length: 28 }, (_, i) => Math.round(1000 * Math.exp(-((i - 9) ** 2) / 32)))

// Give a player a believable answer to one prompt.
function answerPrompt(user, date, i, skill = 0) {
  const seed = `${user.nickname}${date}${i}`
  const answers = promptsFor(date)[i][1]
  const pick = roll(seed + 'miss') < 0.07 ? null : answers[Math.floor((roll(seed) * (1 - skill) + skill) * answers.length)]
  db.submissions.push({
    id: randomUUID(), user_id: user.id, prompt_date: date, round: i + 1,
    raw_answer: pick?.name ?? '', matched_answer: pick?.name ?? null, score: pick && points(pick.tier),
    time_ms: pick ? Math.round(3000 + roll(seed + 'time') * 20000) : 28000,
  })
}

function ensureDay(date, isToday) {
  if (db.prompts.some(p => p.prompt_date === date)) return
  promptsFor(date).forEach(([prompt_text, answers], i) => {
    db.prompts.push({
      id: `${date}:p${i + 1}`, krillion_prompt_id: `p${i + 1}`, prompt_date: date, prompt_text,
      answers: answers.map(a => ({ name: a.name, score: points(a.tier), aliases: [], verified: true })),
    })
    for (const mate of mates) if (!isToday || mate.today) answerPrompt(mate, date, i, mate.skill)
    for (const s of strangers) if (!isToday && date >= gameDate(s.days)) answerPrompt(s, date, i, s.skill)
  })
  db.score_curves.push({ prompt_date: date, dist: CURVE })
}

// A player for the state gallery, partway through today. Each gets a private group, so they never see each other
// and never turn up in yours.
export function newPlayer(answered, alone) {
  seedToday()
  const user = { id: randomUUID(), nickname: 'you' }
  db.users.push(user)
  for (let i = 0; i < Math.min(answered, ROUNDS); i++) answerPrompt(user, gameDate(), i)
  if (!alone) {
    const group = { id: randomUUID(), name: 'Gallery', invite_code: user.id }
    db.groups.push(group)
    for (const member of [user, ...mates]) db.group_members.push({ group_id: group.id, user_id: member.id })
  }
  return user
}

const seedToday = () => ensureDay(gameDate(), true)
for (let d = PAST_DAYS; d > 0; d--) ensureDay(gameDate(d), false)
seedToday()

// ── Supabase ────────────────────────────────────────────────────────────────

function dives() {
  const byDive = new Map()
  for (const s of db.submissions) {
    const key = s.user_id + s.prompt_date
    const d = byDive.get(key) ?? { user_id: s.user_id, prompt_date: s.prompt_date, total: 0, rounds: 0 }
    d.total += s.score ?? 0; d.rounds++
    byDive.set(key, d)
  }
  return [...byDive.values()]
}

// Same as supabase/migrations/014_test_users.sql.
function playerAverages() {
  const finished = dives().filter(d => d.prompt_date < gameDate() || d.rounds >= ROUNDS)
  return db.users.filter(u => !u.is_test).flatMap(({ id, nickname }) => {
    const mine = finished.filter(d => d.user_id === id)
    if (mine.length === 0) return []
    return {
      user_id: id, nickname, dives: mine.length,
      average: mine.reduce((sum, d) => sum + d.total, 0) / mine.length,
      has_krillion: db.submissions.some(s => s.user_id === id && s.score === 100),
    }
  })
}
const VIEWS = { dives, player_averages: playerAverages }

const RELATIONS = {
  group_members: { groups: r => db.groups.find(g => g.id === r.group_id) ?? null, users: r => db.users.find(u => u.id === r.user_id) ?? null },
  groups: { group_members: r => db.group_members.filter(m => m.group_id === r.id) },
  submissions: { users: r => db.users.find(u => u.id === r.user_id) ?? null },
}

// "a, b(c, d(e))" -> ["a", "b(c, d(e))"]
function splitTop(text) {
  const parts = []
  let depth = 0, from = 0
  for (let i = 0; i <= text.length; i++) {
    if (text[i] === '(') depth++
    if (text[i] === ')') depth--
    if (i === text.length || (text[i] === ',' && depth === 0)) { parts.push(text.slice(from, i).trim()); from = i + 1 }
  }
  return parts.filter(Boolean)
}

function project(table, row, select) {
  if (row === null) return null
  const out = {}
  for (const part of splitTop(select || '*')) {
    const [, name, inner] = part.match(/^(\w+)\((.*)\)$/s) ?? []
    if (part === '*') Object.assign(out, row)
    else if (name) {
      const related = RELATIONS[table]?.[name]?.(row)
      if (related === undefined) throw new Error(`no mock relation ${table} -> ${name}`)
      out[name] = Array.isArray(related) ? related.map(r => project(name, r, inner)) : project(name, related, inner)
    } else out[part] = row[part] ?? null
  }
  return out
}

const NOT_FILTERS = new Set(['select', 'order', 'limit', 'on_conflict', 'columns'])
const OPS = {
  eq: (a, b) => String(a) === b,
  gt: (a, b) => (typeof a === 'number' ? a > Number(b) : a > b),
  gte: (a, b) => (typeof a === 'number' ? a >= Number(b) : a >= b),
  lte: (a, b) => (typeof a === 'number' ? a <= Number(b) : a <= b),
  ilike: (a, b) => String(a).toLowerCase() === b.toLowerCase(),
  in: (a, b) => splitTop(b.slice(1, -1)).some(v => v.replace(/^"|"$/g, '') === String(a)),
}

function filterFor(query) {
  const tests = [...query].filter(([k]) => !NOT_FILTERS.has(k)).map(([col, expr]) => {
    const [, op, value] = expr.match(/^(\w+)\.(.*)$/s) ?? []
    if (!OPS[op]) throw new Error(`the mock database doesn't support ${col}=${expr}`)
    return row => OPS[op](row[col], value)
  })
  return row => tests.every(t => t(row))
}

function write(table, body, query, prefer) {
  const keys = query.get('on_conflict')?.split(',') ?? KEYS[table]
  return [body].flat().flatMap(input => {
    const existing = db[table].find(r => keys.every(k => input[k] !== undefined && r[k] === input[k]))
    if (existing) {
      if (prefer.includes('merge-duplicates')) Object.assign(existing, input)
      if (prefer.includes('ignore-duplicates')) return [] // like Postgres, only what was inserted
      return existing
    }
    const row = { ...(KEYS[table][0] === 'id' || table === 'submissions' ? { id: randomUUID() } : {}), ...input }
    if (table === 'groups') row.invite_code = randomUUID().slice(0, 6).toUpperCase()
    db[table].push(row)
    // New players land straight in the pod, so there's someone to dive with.
    if (table === 'users') db.group_members.push({ group_id: pod.id, user_id: row.id })
    return row
  })
}

export function supabase(method, table, query, headers, body) {
  seedToday()
  const prefer = headers.prefer ?? ''
  try {
    if (!VIEWS[table] && !db[table]) throw new Error(`no mock table ${table}`)
    let rows
    if (method === 'GET' || method === 'HEAD') {
      rows = (VIEWS[table]?.() ?? db[table]).filter(filterFor(query))
      // Last column first: sorting is stable, so the first one ends up deciding.
      for (const part of (query.get('order') ?? '').split(',').reverse()) {
        const [col, dir] = part.split('.')
        if (col) rows.sort((a, b) => (a[col] < b[col] ? -1 : a[col] > b[col] ? 1 : 0) * (dir === 'desc' ? -1 : 1))
      }
    } else if (method === 'POST') rows = write(table, body, query, prefer)
    else if (method === 'DELETE') {
      const match = filterFor(query)
      rows = db[table].filter(match)
      db[table] = db[table].filter(r => !match(r))
    } else throw new Error(`the mock database doesn't support ${method}`)

    const total = rows.length
    if (query.has('limit')) rows = rows.slice(0, Number(query.get('limit')))
    const range = { 'content-range': `${rows.length ? `0-${rows.length - 1}` : '*'}/${prefer.includes('count=exact') ? total : '*'}` }
    if (method === 'HEAD') return { status: 200, headers: range }
    if (method !== 'GET' && !prefer.includes('return=representation')) return { status: method === 'POST' ? 201 : 204, headers: range }

    const data = rows.map(r => project(table, r, query.get('select')))
    if ((headers.accept ?? '').includes('vnd.pgrst.object')) {
      if (data.length === 1) return { status: 200, headers: range, body: data[0] }
      return { status: 406, body: { code: 'PGRST116', message: 'Cannot coerce the result to a single JSON object', details: `The result contains ${data.length} rows`, hint: null } }
    }
    return { status: 200, headers: range, body: data }
  } catch (e) {
    console.error(`  [mock] ${method} ${table}: ${e.message}`)
    return { status: 400, body: { code: 'MOCK', message: e.message, details: null, hint: null } }
  }
}

// The saved answer list for "<date>/p1.json.gz". The oldest day has none, like days before lists were saved.
export function answerList(path) {
  const [, date, round] = path.match(/^(\d{4}-\d{2}-\d{2})\/p(\d+)\.json\.gz$/) ?? []
  const prompt = date && date > gameDate(PAST_DAYS) && promptsFor(date)[round - 1]
  if (!prompt) return null
  return prompt[1].map((a, i) => ({ name: a.name, score: points(a.tier), aliases: [`the ${a.name}`, `${a.name}z`], count: 100 - i }))
}

// ── Krillion ────────────────────────────────────────────────────────────────

const plain = text => text.toLowerCase().replace(/[^a-z0-9]/g, '')

function submit({ date, promptId, answer, previewCorrection }) {
  const prompt = promptsFor(date)[Number(promptId.slice(1)) - 1]
  const typed = plain(answer)
  const accept = (tier, name) => ({ accepted: true, tier, score: TIERS[tier], answer: name })
  const correct = a => (previewCorrection ? { accepted: false, correction: a.name } : accept(a.tier, a.name))
  if (typed === 'nope' || typed.length < 2) return { accepted: false }
  if (typed === 'typo') return correct(prompt[1].find(a => a.tier === 'rare'))
  if (typed in TIERS) { // typing a tier's name gets you that tier
    return accept(typed, prompt[1].find(a => a.tier === typed).name)
  }
  const exact = prompt[1].find(a => plain(a.name) === typed)
  if (exact) return accept(exact.tier, exact.name)
  const near = prompt[1].find(a => distance(plain(a.name), typed) <= (typed.length > 5 ? 2 : 1))
  if (near) return correct(near)
  // Anything else gets a made-up but steady tier, so you can just play.
  const names = Object.keys(TIERS)
  return accept(names[Math.floor(roll(typed) ** 1.5 * names.length)], answer)
}

export function krillion(path, body) {
  const date = gameDate()
  if (path === '/api/submit') return submit(body)
  if (path === '/api/today') {
    return { date, dayNumber: 1, revision: 'mock', resetsAt: new Date(Date.parse(date) + DAY + 5 * 3600000).toISOString(), prompts: promptsFor(date).map(([text], i) => ({ id: `p${i + 1}`, text })) }
  }
  if (path === '/api/today/complete') {
    const below = CURVE.slice(0, Math.round((body.score / 700) * CURVE.length)).reduce((a, b) => a + b, 0)
    return { betterThan: (below / CURVE.reduce((a, b) => a + b, 0)) * 100, dist: CURVE }
  }
  return null
}
