// Krillion resets at 05:00 UTC daily. Before that, the active game is "yesterday".
export function getGameDate(): string {
  const now = new Date()
  if (now.getUTCHours() < 5) {
    return new Date(now.getTime() - 86400000).toISOString().split('T')[0]
  }
  return now.toISOString().split('T')[0]
}
