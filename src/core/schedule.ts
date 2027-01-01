import { addDays, localDay, readingDays } from './dates'
import { live, paceOf } from './pace'
import { chapterPages, partition } from './plan'
import type { Edition, Mark, Meeting, Run, Schedule } from './types'

export interface DayPlan { day: string; chapters: number[] }
interface Input { edition: Edition; meetings: Meeting[]; schedule: Schedule; marks: Mark[]; runs: Run[]; bookId: string; now: string }

const readOf = (marks: Mark[], bookId: string, before?: string) =>
  new Set(live(marks).filter(m => m.bookId === bookId && (!before || localDay(m.at) < before)).map(m => m.chapter))

/**
 * Qué capítulos le tocan a esta persona cada día, hasta cada reunión.
 * Se calcula con lo leído hasta ayer, así que lo de hoy no cambia mientras marcas,
 * y lo que quedó sin leer pasa solo a tu siguiente día de lectura.
 */
export function personalPlan({ edition, meetings, schedule, marks, bookId, now }: Input): DayPlan[] {
  const today = localDay(now), pages = chapterPages(edition), done = readOf(marks, bookId, today)
  const out: DayPlan[] = []
  let from = today, covered = 0
  for (const m of meetings.filter(m => m.date > today)) { // lo pendiente de reuniones pasadas se suma a la siguiente
    const pending = pages.map((_, i) => i + 1).filter(c => c > covered && c <= m.upTo && !done.has(c))
    const days = readingDays(from, addDays(m.date, -1), schedule.days, schedule.pausedUntil)
    from = m.date
    if (!days.length) continue
    covered = m.upTo
    partition(pending.map(c => pages[c - 1]), days.length).forEach(([x, y], i) => out.push({ day: days[i], chapters: pending.slice(x, y) }))
  }
  return out
}

export interface Forecast { meeting: Meeting; need: number; have: number; ok: boolean; reaches: number; days: number; fix: { days: number; minutes: number } | null }
/** ¿Le alcanza el tiempo para llegar a la próxima reunión? */
export function forecast({ edition, meetings, schedule, marks, runs, bookId, now }: Input): Forecast | null {
  const today = localDay(now), meeting = meetings.find(m => m.date > today)
  if (!meeting) return null
  const pages = chapterPages(edition), pace = paceOf(marks, runs, now).value, done = readOf(marks, bookId)
  const pending = pages.map((_, i) => i + 1).filter(c => c <= meeting.upTo && !done.has(c))
  const need = Math.round(pending.reduce((a, c) => a + pages[c - 1], 0) * pace)
  const readToday = live(marks).some(m => localDay(m.at) === today)
  const span = (days: number[]) => readingDays(readToday ? addDays(today, 1) : today, addDays(meeting.date, -1), days, schedule.pausedUntil).length
  const days = span(schedule.days), have = days * schedule.minutes
  let left = have, reaches = 0
  for (const c of pending) { left -= pages[c - 1] * pace; if (left < -0.5) break; reaches = c }
  let fix: Forecast['fix'] = null
  if (have < need) search: for (let n = schedule.days.length; n <= 7; n++) {
    const set = [...schedule.days]
    for (const d of [3, 5, 1, 6, 2, 4, 7]) if (set.length < n && !set.includes(d)) set.push(d)
    for (let min = Math.ceil(schedule.minutes / 5) * 5; min <= Math.max(45, schedule.minutes); min += 5)
      if (span(set) * min >= need) { fix = { days: n, minutes: min }; break search }
  }
  return { meeting, need, have, ok: have >= need, reaches, days, fix }
}
