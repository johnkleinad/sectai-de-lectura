import { localDay } from './dates'
import type { Mark, Run } from './types'

/** Único lugar para ajustar el tiempo de lectura. */
export const PACE = {
  min: 0.5, max: 6,     // minutos por página creíbles; fuera de aquí no cuenta para el ritmo
  default: 2,           // mientras no haya ritmo propio
  recent: 10,           // bloques recientes que se promedian
  enoughPages: 15,      // páginas medidas que hacen falta para usar el ritmo propio
  askAfter: 90,         // minutos sin tocar nada: la app pregunta en vez de contarlos
}
const ms = (s: string) => Date.parse(s)
export const live = (marks: Mark[]) => marks.filter(m => !m.undoneAt).sort((a, b) => a.at.localeCompare(b.at) || a.chapter - b.chapter)
const ordered = (r: Run) => [...r.events].sort((a, b) => a.at.localeCompare(b.at))

/** Tramos activos de una lectura, sin pausas. El tramo abierto llega hasta `now`, o se corta si hay que preguntar. */
export function stretches(r: Run, now: string, touched: string[] = []): [number, number][] {
  const out: [number, number][] = []
  let open: number | null = null
  for (const e of ordered(r)) {
    if (e.kind === 'start' || e.kind === 'resume') open ??= ms(e.at)
    else if (e.kind !== 'confirm' && open != null) { out.push([open, Math.max(open, ms(e.at))]); open = null }
  }
  if (open != null) {
    const anchor = Math.max(open, ...ordered(r).map(e => ms(e.at)), ...touched.map(ms))
    const end = ms(now)
    out.push([open, Math.max(open, end - anchor > PACE.askAfter * 6e4 ? anchor : end)])
  }
  return out
}
export type RunState = 'reading' | 'paused' | 'ask' | 'closed'
export function runState(r: Run, marks: Mark[], now: string): { state: RunState; anchor: string } {
  const ev = ordered(r), last = ev[ev.length - 1]
  const anchor = [last.at, ...marks.filter(m => m.runId === r.id).map(m => m.at)].sort().pop()!
  if (r.closed || ev.some(e => e.kind === 'end')) return { state: 'closed', anchor }
  if (last.kind === 'pause') return { state: 'paused', anchor }
  return { state: ms(now) - ms(anchor) > PACE.askAfter * 6e4 ? 'ask' : 'reading', anchor }
}
export const openRun = (runs: Run[]) => runs.find(r => !r.closed && !r.events.some(e => e.kind === 'end')) ?? null
export const activeMinutes = (r: Run, marks: Mark[], now: string) =>
  stretches(r, now, marks.filter(m => m.runId === r.id).map(m => m.at)).reduce((a, [x, y]) => a + (y - x), 0) / 6e4

interface Block { marks: Mark[]; minutes: number; pages: number; from: number; to: number }
/** Reparte el tiempo activo entre marcas. Los capítulos marcados de golpe se juntan en un solo bloque. */
function blocksOf(marks: Mark[], runs: Run[], now: string) {
  const all = runs.flatMap(r => stretches(r, now, marks.filter(m => m.runId === r.id).map(m => m.at))).sort((a, b) => a[0] - b[0])
  const between = (x: number, y: number) => all.reduce((a, [s, e]) => a + Math.max(0, Math.min(e, y) - Math.max(s, x)), 0) / 6e4
  const blocks: Block[] = []
  let prev = -Infinity
  for (const m of live(marks)) {
    const t = ms(m.at), min = between(prev, t), last = blocks[blocks.length - 1]
    if (m.runId) {
      const burst = last && last.to === prev && last.marks[0].runId && m.pages > 0 && min / m.pages < PACE.min
      if (burst) { last.marks.push(m); last.minutes += min; last.pages += m.pages; last.to = t }
      else blocks.push({ marks: [m], minutes: min, pages: m.pages, from: prev, to: t })
    }
    prev = t
  }
  return { blocks, all }
}
const credible = (b: Block) => b.pages > 0 && b.minutes / b.pages >= PACE.min && b.minutes / b.pages <= PACE.max

/** Ritmo propio, solo de tiempo medido y creíble. */
export function paceOf(marks: Mark[], runs: Run[], now: string) {
  const good = blocksOf(marks, runs, now).blocks.filter(credible).slice(-PACE.recent)
  const pages = good.reduce((a, b) => a + b.pages, 0)
  return pages < PACE.enoughPages ? { value: PACE.default, own: false } : { value: good.reduce((a, b) => a + b.minutes, 0) / pages, own: true }
}
/** Minutos leídos por día. Un bloque demasiado lento se descarta: lo más probable es que el teléfono se quedara abierto. */
export function minutesByDay(marks: Mark[], runs: Run[], now: string) {
  const { blocks, all } = blocksOf(marks, runs, now), out = new Map<string, number>()
  const slow = blocks.filter(b => b.pages > 0 && b.minutes / b.pages > PACE.max)
  for (const [s, e] of all) {
    const lost = slow.reduce((a, b) => a + Math.max(0, Math.min(e, b.to) - Math.max(s, b.from)), 0)
    const day = localDay(new Date(s)), min = (e - s - lost) / 6e4
    if (min > 0) out.set(day, (out.get(day) ?? 0) + min)
  }
  return out
}
/** Minutos de cada capítulo, para el resumen. Falta la clave si no se midió. */
export function minutesByMark(marks: Mark[], runs: Run[], now: string) {
  const out = new Map<string, number>()
  for (const b of blocksOf(marks, runs, now).blocks) if (credible(b)) for (const m of b.marks) out.set(m.id, (b.minutes * m.pages) / b.pages)
  return out
}
