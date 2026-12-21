import { distance } from 'fastest-levenshtein'
import type { Answer, MatchResult } from '@/lib/types'

function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function dlThreshold(len: number): number {
  if (len <= 4) return 0
  if (len <= 7) return 1
  if (len <= 11) return 2
  return 3
}

// Damerau-Levenshtein: handles transpositions (teh -> the) as 1 edit
function dlDistance(a: string, b: string): number {
  if (a === b) return 0

  // fastest-levenshtein doesn't do transpositions natively, so we supplement:
  // for short strings where transposition is the likely diff, check if swapping
  // adjacent chars in `a` produces `b` and return 1
  if (Math.abs(a.length - b.length) === 0) {
    for (let i = 0; i < a.length - 1; i++) {
      const swapped = a.slice(0, i) + a[i + 1] + a[i] + a.slice(i + 2)
      if (swapped === b) return 1
    }
  }

  return distance(a, b)
}

// Check if input is an acronym/initialism of a phrase (e.g. "ln" → "log naturalis" won't work,
// but "NYC" → "new york city" will). Also handles token prefix: "nat log" → "natural logarithm".
function isAbbreviationOf(input: string, phrase: string): boolean {
  const inputTokens = input.split(' ').filter(Boolean)
  const phraseTokens = phrase.split(' ').filter(Boolean)

  // Input must be shorter than phrase
  if (inputTokens.length >= phraseTokens.length) return false

  // All input tokens must be prefixes of corresponding phrase tokens (in order)
  for (let i = 0; i < inputTokens.length; i++) {
    if (!phraseTokens[i]?.startsWith(inputTokens[i])) return false
  }
  return true
}

export function matchAnswer(input: string, answers: Answer[]): MatchResult {
  const norm = normalize(input)
  const normNoSpaces = norm.replace(/\s/g, '')

  for (const answer of answers) {
    const candidates = [
      normalize(answer.name),
      ...answer.aliases.map(normalize),
    ]
    const candidatesNoSpaces = candidates.map((c) => c.replace(/\s/g, ''))

    // Exact match (with and without spaces)
    if (candidates.includes(norm) || candidatesNoSpaces.includes(normNoSpaces)) {
      return { matched: true, answer, exact: true }
    }
  }

  // Abbreviation / token-prefix pass (e.g. "nat log" → "natural logarithm")
  if (norm.length >= 2) {
    for (const answer of answers) {
      const candidates = [
        normalize(answer.name),
        ...answer.aliases.map(normalize),
      ]
      for (const candidate of candidates) {
        if (isAbbreviationOf(norm, candidate)) {
          return { matched: true, answer, exact: false }
        }
      }
    }
  }

  // Fuzzy pass
  let bestAnswer: Answer | null = null
  let bestDist = Infinity
  let matchCount = 0

  for (const answer of answers) {
    const candidates = [
      normalize(answer.name),
      ...answer.aliases.map(normalize),
    ]

    for (const candidate of candidates) {
      const threshold = dlThreshold(Math.max(norm.length, candidate.length))
      if (threshold === 0) continue

      const d = dlDistance(norm, candidate)
      if (d <= threshold) {
        if (d < bestDist) {
          bestDist = d
          bestAnswer = answer
          matchCount = 1
        } else if (d === bestDist && bestAnswer !== answer) {
          matchCount++
        }
      }
    }
  }

  // Reject if ambiguous (two different answers at same edit distance)
  if (bestAnswer && matchCount === 1) {
    return { matched: true, answer: bestAnswer, exact: false }
  }

  return { matched: false }
}
