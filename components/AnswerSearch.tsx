'use client'

import { useEffect, useState } from 'react'
import { MIN_SEARCH_LENGTH } from '@/lib/krillion/answer-search'
import { TIER_LABELS, type AnswerMatch } from '@/lib/types'

type Result = { search: string; matches: AnswerMatch[]; total: number } | { search: string; failed: true }

// Look through every answer Krillion accepted for a prompt, by name or alias.
export default function AnswerSearch({ promptId, total, myUserId }: {
  promptId: string; total: number; myUserId: string | undefined
}) {
  const [text, setText] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result | null>(null)
  const search = text.trim()
  const active = search.length >= MIN_SEARCH_LENGTH

  useEffect(() => {
    if (!active) return
    const abort = new AbortController()
    // Wait for a pause in the typing.
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ prompt: promptId, q: search, ...(myUserId && { user: myUserId }) })
        const res = await fetch(`/api/answers?${params}`, { signal: abort.signal })
        if (!res.ok) throw new Error(`search returned ${res.status}`)
        const found = await res.json()
        if (!abort.signal.aborted) setResult({ search, ...found })
      } catch {
        if (!abort.signal.aborted) setResult({ search, failed: true })
      }
    }, 250)
    return () => { clearTimeout(timer); abort.abort() }
  }, [active, search, promptId, myUserId, attempt])

  // The last results stay up, dimmed, until the new ones are in.
  const pending = result?.search !== search
  const note = { color: '#7d93b8', fontSize: '15px', padding: '8px 10px' } as const

  return (
    <div style={{ marginTop: '12px', fontFamily: 'var(--font-vt323), monospace', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
      <input
        className="kp-input"
        type="search"
        value={text}
        onChange={e => setText(e.target.value)}
        maxLength={100}
        placeholder={`SEARCH ALL ${total.toLocaleString('en-US')} ANSWERS`}
        aria-label="Search all answers"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        style={{ fontSize: '18px', padding: '8px 10px 6px' }}
      />
      {active && (
        <div aria-live="polite" style={{ background: '#0b1526', opacity: result && pending ? 0.5 : 1 }}>
          {!result ? <p style={note}>SEARCHING...</p>
            : 'failed' in result ? (
              pending ? <p style={note}>SEARCHING...</p>
                : <button className="kp-btn-cyan" onClick={() => { setResult(null); setAttempt(n => n + 1) }} style={{ marginTop: '8px' }}>COULDN&apos;T SEARCH — RETRY</button>
            )
            : result.matches.length === 0 ? <p style={note}>{pending ? 'SEARCHING...' : 'NOT ON THE LIST'}</p>
            : (
              <>
                <ul style={{ maxHeight: '320px', overflowY: 'auto' }}>
                  {result.matches.map(({ name, score, alias }, i) => (
                    <li key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '6px 10px', borderBottom: '1px solid #1b3050' }}>
                      <span style={{ minWidth: 0, overflowWrap: 'anywhere', lineHeight: 1.2 }}>
                        <span style={{ fontSize: '17px', color: '#e8f1ff' }}>{name}</span>
                        {alias && <span style={{ display: 'block', fontSize: '14px', color: '#7d93b8' }}>ALSO: {alias}</span>}
                      </span>
                      <span style={{ flexShrink: 0, textAlign: 'right', color: '#7d93b8', lineHeight: 1.1 }}>
                        <span style={{ display: 'block', fontSize: '17px' }}>+{score}</span>
                        <span style={{ fontSize: '13px' }}>{TIER_LABELS[score]}</span>
                      </span>
                    </li>
                  ))}
                </ul>
                {result.total > result.matches.length && (
                  <p style={note}>TOP {result.matches.length} OF {result.total.toLocaleString('en-US')} — KEEP TYPING TO NARROW IT DOWN</p>
                )}
              </>
            )}
        </div>
      )}
    </div>
  )
}
