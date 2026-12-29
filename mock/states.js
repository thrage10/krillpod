// Every state of the dive screen. Used twice: states.html lists these, and the server adds
// this file to /dive/<date>?mock=<state> to drive the real page there.
//
//   round  prompts already answered, plus one      left   seconds on the (frozen) clock
//   type   put this in the input                   enter  ...and submit it
//   alone  not in a group                          hang / fail  requests matching this never finish / fail
const STATES = {
  Answering: {
    prompt:     { name: 'New prompt', round: 1, left: 28 },
    typing:     { name: 'Typing', round: 3, left: 19, type: 'my answer' },
    urgent:     { name: 'Last 5 seconds', round: 3, left: 4, type: 'my ans' },
    checking:   { name: 'Checking answer', round: 3, left: 14, type: 'rare', enter: true, hang: '/api/dive/submit' },
    nomatch:    { name: 'No match', round: 3, left: 11, type: 'nope', enter: true },
    didyoumean: { name: 'Did you mean', round: 3, left: 9, type: 'typo', enter: true },
    checkfailed: { name: "Couldn't check", round: 3, left: 11, type: 'rare', enter: true, fail: '/api/dive/submit' },
    savefailed: { name: "Couldn't save at 0", round: 3, left: 0, fail: '/api/dive/submit' },
  },
  Descending: {
    descent:    { name: 'Descent (looped)', round: 4, left: 12, type: 'deep cut', enter: true, loop: true },
  },
  Result: {
    plankton:   { name: 'Plankton', round: 3, left: 12, type: 'plankton', enter: true },
    tooclever:  { name: 'Too Clever', round: 3, left: 12, type: 'too clever', enter: true },
    schooler:   { name: 'Schooler', round: 3, left: 12, type: 'schooler', enter: true },
    rare:       { name: 'Rare', round: 3, left: 12, type: 'rare', enter: true },
    deepcut:    { name: 'Deep Cut', round: 3, left: 12, type: 'deep cut', enter: true },
    krillion:   { name: 'One in a Krillion', round: 3, left: 12, type: 'krillion', enter: true },
    solo:       { name: 'No group', round: 1, left: 12, type: 'schooler', enter: true, alone: true },
    timesup:    { name: "Time's up", round: 3, left: 0 },
  },
  'Start, end and errors': {
    loading:    { name: 'Loading', round: 1, left: 28, hang: '/prompts' },
    failed:     { name: "Couldn't load", round: 1, left: 28, fail: '/submissions' },
    expired:    { name: 'Day rolled over', round: 5, left: 12, type: 'rare', enter: true, expire: true },
    lastround:  { name: 'After the last prompt', round: 7, left: 12, type: 'krillion', enter: true, hang: 'select=groups' },
    recap:      { name: 'Recap (no group)', round: 8, left: 0, alone: true },
  },
}

function driveTo(state) {
  // A fresh player for this frame. Synchronous, so it's ready before the app starts.
  const xhr = new XMLHttpRequest()
  xhr.open('POST', `/__mock/player?answered=${state.round - 1}${state.alone ? '&alone' : ''}`, false)
  xhr.send()
  const player = JSON.parse(xhr.responseText)

  // Frames share localStorage, so give each one its own copy of the app's keys.
  const now = Date.now()
  const own = new Map([
    ['krillpod_user', JSON.stringify(player)],
    [`krillpod_round_${location.pathname.split('/')[2]}_${player.id}`, JSON.stringify({ round: state.round, startedAt: new Date(now - (28 - state.left) * 1000) })],
  ])
  const { getItem, setItem } = Storage.prototype
  Storage.prototype.getItem = function (key) { return key.startsWith('krillpod') ? own.get(key) ?? null : getItem.call(this, key) }
  Storage.prototype.setItem = function (key, value) { if (key.startsWith('krillpod')) own.set(key, value); else setItem.call(this, key, value) }

  // Hold the clock still until you play on.
  const realNow = Date.now
  Date.now = () => now
  addEventListener('click', e => { if (e.target.closest('button')?.textContent.includes('DESCEND')) Date.now = realNow }, true)

  const realFetch = window.fetch
  window.fetch = (input, init) => {
    const url = String(input.url ?? input)
    if (state.hang && url.includes(state.hang)) return new Promise(() => {})
    if (state.fail && url.includes(state.fail)) return Promise.resolve(Response.json({ message: 'mock failure' }, { status: 400 }))
    if (state.expire && url.includes('/api/dive/submit')) return Promise.resolve(Response.json({ matched: false, expired: true }))
    return realFetch(input, init)
  }

  if (!state.type) return
  const waiting = setInterval(() => {
    const input = document.querySelector('input.kp-input')
    if (!input || !Object.keys(input).some(key => key.startsWith('__reactProps'))) return // not interactive yet
    clearInterval(waiting)
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, state.type)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    if (state.enter) setTimeout(() => { if (state.loop) loopDescent(); document.querySelector('.kp-btn-pink').click() }, 80)
  }, 50)
}

// The descent ends itself on a timer of a few seconds: swallow that, and replay the scenery instead.
function loopDescent() {
  const realTimeout = window.setTimeout
  window.setTimeout = (fn, ms, ...args) => {
    if (!(ms >= 1800 && ms < 9000)) return realTimeout(fn, ms, ...args)
    return setInterval(() => {
      for (const a of document.getAnimations()) if (a.animationName === 'kp-descent-scroll') { a.cancel(); a.play() }
    }, ms)
  }
}

const wanted = new URLSearchParams(location.search).get('mock')
if (wanted) driveTo(Object.assign({}, ...Object.values(STATES))[wanted])
