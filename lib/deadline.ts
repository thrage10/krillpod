const TIME_OPTIONS = [
  { label: 'noon',     hourET: 12 },
  { label: '6pm',      hourET: 18 },
  { label: '9pm',      hourET: 21 },
  { label: 'midnight', hourET: 0  },
] as const

export type TimeOption = typeof TIME_OPTIONS[number]
export { TIME_OPTIONS }

// Convert a desired hour in America/New_York to a UTC Date.
// Handles DST by computing the offset from the current moment.
// If that hour has already passed today (ET), targets tomorrow instead.
export function nextDeadlineET(hourET: number): Date {
  const now = new Date()

  const etParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false,
  }).formatToParts(now)

  const p = (type: string) => parseInt(etParts.find(e => e.type === type)!.value)
  const etYear = p('year'), etMonth = p('month'), etDay = p('day'), etHour = p('hour')

  // offset = UTC - (ET components treated as UTC) → positive, e.g. 18000000 for EST (UTC-5)
  const etAsUtc = Date.UTC(etYear, etMonth - 1, etDay, etHour, p('minute'), p('second'))
  const offsetMs = now.getTime() - etAsUtc

  // midnight (hourET=0): always targets "tonight" i.e. tomorrow calendar day
  const isAlreadyPast = hourET === 0 ? true : etHour >= hourET
  const targetDay = isAlreadyPast ? etDay + 1 : etDay

  const targetEtAsUtc = Date.UTC(etYear, etMonth - 1, targetDay, hourET, 0, 0)
  return new Date(targetEtAsUtc + offsetMs)
}

// Human-readable label for when the deadline falls, relative to now
export function deadlineLabel(deadline: Date): string {
  const now = new Date()
  const diffH = (deadline.getTime() - now.getTime()) / 3_600_000

  const timeStr = deadline.toLocaleTimeString('en-US', {
    hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  })

  if (diffH < 20) return `today at ${timeStr}`
  if (diffH < 44) return `tomorrow at ${timeStr}`
  return deadline.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) + ` at ${timeStr}`
}
