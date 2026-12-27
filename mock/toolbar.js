/* eslint-disable @next/next/no-location-assign-relative-destination -- plain page script, no router here */
// Added to every page by `npm run dev:mock`: a small MOCK menu in the corner (except in the state gallery).
(() => {
  // There are no live updates here; keep the client from retrying the connection forever.
  window.WebSocket = new Proxy(window.WebSocket, {
    construct: (WS, [url, protocols]) => String(url).includes('/realtime/')
      ? Object.assign(new EventTarget(), { readyState: 0, send() {}, close() {} })
      : new WS(url, protocols),
  })

  if (new URLSearchParams(location.search).has('mock')) return

  async function restart() {
    const user = JSON.parse(localStorage.getItem('krillpod_user') ?? 'null')
    const today = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10)
    if (!user) { location.assign('/'); return }
    await fetch(`/__supabase/rest/v1/submissions?user_id=eq.${user.id}&prompt_date=eq.${today}`, { method: 'DELETE' })
    localStorage.removeItem(`krillpod_round_${today}_${user.id}`)
    location.assign(`/dive/${today}`)
  }

  addEventListener('load', () => {
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;right:8px;bottom:8px;z-index:99999'
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML = `<style>
        details { font: 13px/1.45 system-ui; color: #dfe7f5; background: #1b2230f2; border: 1px solid #3a475f; border-radius: 6px; max-width: 230px }
        summary { cursor: pointer; padding: 3px 9px; list-style: none; opacity: .75; text-align: right } summary::-webkit-details-marker { display: none }
        div { padding: 2px 12px 10px } p { margin: 8px 0 0; color: #a9b8d2 } b { color: #dfe7f5 }
        button, a { display: block; box-sizing: border-box; width: 100%; margin-top: 6px; padding: 6px; font: inherit; text-align: center; color: #0b1526; background: #6fd6ff; border: 0; border-radius: 4px; cursor: pointer; text-decoration: none }
      </style>
      <details><summary>MOCK</summary><div>
        <button>Restart today's dive</button>
        <a href="/states">See every state</a>
        <p>Answers to try: <b>plankton</b>, <b>too clever</b>, <b>schooler</b>, <b>rare</b>, <b>deep cut</b> or <b>krillion</b> for that tier, <b>nope</b> for no match, <b>typo</b> for "did you mean".</p>
      </div></details>`
    root.querySelector('button').onclick = restart
    document.documentElement.append(host)
  })
})()
