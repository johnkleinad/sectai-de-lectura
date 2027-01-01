import { addDays, localDay, mondayOf } from './dates'
import { live, minutesByDay, paceOf } from './pace'
import type { Mark, Run } from './types'

export interface Sum { pages: number; chapters: number; minutes: number; days: number }
export function stats(marks: Mark[], runs: Run[], now: string) {
  const l = live(marks).map(m => ({ ...m, day: localDay(m.at) })), min = minutesByDay(marks, runs, now)
  const today = localDay(now), monday = mondayOf(today)
  const sum = (test: (d: string) => boolean): Sum => {
    const on = l.filter(m => test(m.day)), times = [...min].filter(([d]) => test(d))
    return {
      pages: on.reduce((a, m) => a + m.pages, 0), chapters: on.length,
      minutes: Math.round(times.reduce((a, [, v]) => a + v, 0)),
      days: new Set([...on.map(m => m.day), ...times.map(([d]) => d)]).size,
    }
  }
  return {
    today: sum(d => d === today), week: sum(d => d >= monday && d <= today),
    month: sum(d => d.slice(0, 7) === today.slice(0, 7)), total: sum(() => true), pace: paceOf(marks, runs, now),
    /** Las últimas 2 semanas, del día más viejo a hoy. */
    daily: Array.from({ length: 14 }, (_, i) => { const day = addDays(today, i - 13); return { day, ...sum(d => d === day) } }),
  }
}
