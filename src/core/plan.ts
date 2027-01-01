import type { Edition, Meeting, Session } from './types'

/** Páginas de cada capítulo: donde empieza el siguiente menos donde empieza este. */
export const chapterPages = (e: Pick<Edition, 'starts' | 'last'>) =>
  e.starts.map((s, i) => (i + 1 < e.starts.length ? e.starts[i + 1] : e.last + 1) - s)

/**
 * Reparte `sizes` en `k` grupos seguidos, sin partir ninguno, lo más parejos posible
 * (minimiza la suma de cuadrados de la diferencia contra el promedio).
 */
export function partition(sizes: number[], k: number): [number, number][] {
  const n = sizes.length
  if (!n) return []
  k = Math.max(1, Math.min(k, n))
  const sum = [0]
  for (const s of sizes) sum.push(sum[sum.length - 1] + s)
  const goal = sum[n] / k
  const cost = Array.from({ length: k + 1 }, () => Array<number>(n + 1).fill(Infinity))
  const from = Array.from({ length: k + 1 }, () => Array<number>(n + 1).fill(0))
  cost[0][0] = 0
  for (let g = 1; g <= k; g++) for (let j = g; j <= n; j++) for (let i = g - 1; i < j; i++) {
    const c = cost[g - 1][i] + (sum[j] - sum[i] - goal) ** 2
    if (c < cost[g][j]) { cost[g][j] = c; from[g][j] = i }
  }
  const out: [number, number][] = []
  for (let g = k, j = n; g > 0; g--) { out.unshift([from[g][j], j]); j = from[g][j] }
  return out
}

export function splitSessions(e: Pick<Edition, 'starts' | 'last'>, k: number): Session[] {
  return partition(chapterPages(e), k).map(([a, b], i) => ({ ord: i + 1, from: a + 1, to: b }))
}
/** Número de sesiones sugerido: unas 15 páginas cada una, en pares para que haya mitad. */
export const suggestSessions = (e: Pick<Edition, 'starts' | 'last'>) => {
  const total = chapterPages(e).reduce((a, b) => a + b, 0)
  const k = Math.round(total / 15 / 2) * 2
  return Math.max(2, Math.min(k, 20, e.starts.length))
}
export function placeMeetings(sessions: Session[], dates: string[]): Meeting[] {
  return dates.map((date, i) => ({ ord: i + 1, date, upTo: sessions[Math.ceil((sessions.length * (i + 1)) / dates.length) - 1].to }))
}

export interface IndexProblem { chapter: number; text: string }
export const LONG_CHAPTER = 25
/** Revisa un índice, venga de la IA o escrito a mano. Errores frenan; avisos no. */
export function checkIndex(labels: string[], starts: (number | null)[], last: number | null) {
  const errors: IndexProblem[] = [], warnings: IndexProblem[] = []
  starts.forEach((s, i) => {
    const c = i + 1
    if (s == null || !Number.isInteger(s) || s < 1) errors.push({ chapter: c, text: 'Falta la página' })
    else if (i && starts[i - 1] != null && s <= starts[i - 1]!) errors.push({ chapter: c, text: `Empieza en la ${s}, antes que el capítulo anterior` })
    if (!labels[i]?.trim()) errors.push({ chapter: c, text: 'Falta el número o nombre' })
  })
  const end = starts[starts.length - 1]
  if (last == null) errors.push({ chapter: starts.length, text: 'Falta la última página del libro: el índice no la dice' })
  else if (end != null && last < end) errors.push({ chapter: starts.length, text: 'La última página va antes de que empiece el último capítulo' })
  if (!errors.length) chapterPages({ starts: starts as number[], last: last! }).forEach((p, i) => {
    if (p > LONG_CHAPTER) warnings.push({ chapter: i + 1, text: `Tiene ${p} páginas. Revisa que no falte un capítulo` })
  })
  return { errors, warnings }
}
/** Capítulos fáciles de leer: "V y VI", "VII a IX". */
export const rangeLabel = (labels: string[]) =>
  labels.length === 0 ? '' : labels.length === 1 ? labels[0] : `${labels[0]} ${labels.length === 2 ? 'y' : 'a'} ${labels[labels.length - 1]}`
