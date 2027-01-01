import { describe, expect, it } from 'vitest'
import { checkIndex, chapterPages, partition, placeMeetings, rangeLabel, splitSessions, suggestSessions } from '../src/core/plan'
import { ZARCO } from '../src/core/sample'
import { forecast, personalPlan } from '../src/core/schedule'
import { activeMinutes, minutesByMark, PACE, paceOf, runState } from '../src/core/pace'
import { stats } from '../src/core/stats'
import { localDay, readingDays } from '../src/core/dates'
import type { EventKind, Mark, Run } from '../src/core/types'

const B = 'b', ed = { ...ZARCO, own: false }
const T = (day: string, hm: string) => new Date(`${day}T${hm}:00-06:00`).toISOString()
let n = 0
const mark = (chapter: number, at: string, runId: string | null = null, pages = chapterPages(ZARCO)[chapter - 1]): Mark => ({ id: `m${++n}`, bookId: B, chapter, runId, at, pages, undoneAt: null })
const run = (id: string, ...ev: [EventKind, string, boolean?][]): Run => ({ id, closed: ev.some(e => e[0] === 'end'), events: ev.map(([kind, at, typed]) => ({ id: `e${++n}`, kind, at, typed: !!typed })) })

describe('plan', () => {
  it('reproduce el ejemplo del diseño: 25 capítulos en 12 sesiones', () => {
    const s = splitSessions(ZARCO, 12), p = chapterPages(ZARCO)
    expect(s.map(x => [x.from, x.to])).toEqual([[1, 2], [3, 4], [5, 6], [7, 9], [10, 11], [12, 13], [14, 16], [17, 18], [19, 20], [21, 21], [22, 23], [24, 25]])
    expect(s.map(x => p.slice(x.from - 1, x.to).reduce((a, b) => a + b))).toEqual([8, 16, 14, 14, 14, 16, 18, 16, 12, 18, 12, 18])
    expect(suggestSessions(ZARCO)).toBe(12)
    expect(placeMeetings(s, ['2027-02-13', '2027-02-27']).map(m => m.upTo)).toEqual([13, 25])
  })
  it('nunca pierde ni repite capítulos', () => {
    for (let t = 0; t < 200; t++) {
      const sizes = Array.from({ length: 1 + (t * 7) % 40 }, (_, i) => 1 + ((i * 31 + t * 17) % 29)), g = partition(sizes, 1 + (t % 15))
      expect(g[0][0]).toBe(0); expect(g[g.length - 1][1]).toBe(sizes.length)
      g.forEach(([a, b], i) => { expect(b).toBeGreaterThan(a); if (i) expect(a).toBe(g[i - 1][1]) })
    }
  })
  it('revisa el índice', () => {
    expect(checkIndex(ZARCO.labels, ZARCO.starts, 176).errors).toEqual([])
    expect(checkIndex(ZARCO.labels, ZARCO.starts, null).errors[0].text).toMatch(/última página/)
    const bad = [...ZARCO.starts]; bad[4] = 15
    expect(checkIndex(ZARCO.labels, bad, 176).errors).toEqual([{ chapter: 5, text: expect.stringContaining('15') }])
    const gap = ZARCO.starts.filter((_, i) => i < 10 || i > 14)
    expect(checkIndex(gap.map(String), gap, 176).warnings[0].chapter).toBe(10)
  })
  it('nombra rangos', () => { expect(rangeLabel(['V'])).toBe('V'); expect(rangeLabel(['V', 'VI'])).toBe('V y VI'); expect(rangeLabel(['VII', 'VIII', 'IX'])).toBe('VII a IX') })
})

const meetings = placeMeetings(splitSessions(ZARCO, 12), ['2027-02-13', '2027-02-27'])
const ana = { days: [1, 3, 5], at: '21:00', minutes: 30, notify: true, pausedUntil: null }
const base = { edition: ed, meetings, schedule: ana, marks: [] as Mark[], runs: [] as Run[], bookId: B, now: T('2027-02-01', '08:00') }

describe('horario', () => {
  it('a quien lee 3 días por semana le salen las sesiones del ejemplo', () => {
    const p = personalPlan(base)
    expect(p.slice(0, 6).map(d => d.day)).toEqual(['2027-02-01', '2027-02-03', '2027-02-05', '2027-02-08', '2027-02-10', '2027-02-12'])
    expect(p.flatMap(d => d.chapters)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1))
  })
  it('lo de hoy no cambia al marcar; lo no leído pasa al siguiente día', () => {
    const first = personalPlan(base)[0].chapters
    expect(personalPlan({ ...base, marks: [mark(first[0], T('2027-02-01', '21:10'))] })[0].chapters).toEqual(first)
    const next = personalPlan({ ...base, now: T('2027-02-03', '08:00'), marks: [mark(1, T('2027-02-01', '21:10'))] })[0]
    expect(next.day).toBe('2027-02-03'); expect(next.chapters[0]).toBe(2)
  })
  it('lo pendiente de una reunión pasada se suma a la siguiente', () => {
    const p = personalPlan({ ...base, now: T('2027-02-14', '08:00'), marks: [1, 2, 3].map(c => mark(c, T('2027-02-05', '21:00'))) })
    expect(p.flatMap(d => d.chapters)).toEqual(Array.from({ length: 22 }, (_, i) => i + 4))
  })
  it('Ana llega y Luis no, con salida propuesta', () => {
    const a = forecast(base)!; expect([a.need, a.have, a.ok]).toEqual([164, 180, true])
    const l = forecast({ ...base, schedule: { ...ana, days: [2, 4], minutes: 20 } })!
    expect([l.need, l.have, l.ok]).toEqual([164, 80, false]); expect(l.reaches).toBe(6)
    const days = readingDays('2027-02-01', '2027-02-12', [2, 4, 3, 5, 1].slice(0, l.fix!.days)).length
    expect(days * l.fix!.minutes).toBeGreaterThanOrEqual(164)
  })
  it('el día es el de Ciudad de México, no el universal', () => { expect(localDay('2027-02-02T03:00:00Z')).toBe('2027-02-01') })
})

describe('tiempo de lectura', () => {
  const d = '2027-02-01'
  it('descuenta pausas', () => {
    const r = run('r', ['start', T(d, '21:00')], ['pause', T(d, '21:10')], ['resume', T(d, '21:40')], ['end', T(d, '21:50')])
    const m = [mark(1, T(d, '21:08'), 'r'), mark(2, T(d, '21:46'), 'r')] // 4 páginas cada uno: 8 min, y 2 + 6 min
    expect(activeMinutes(r, m, T(d, '23:00'))).toBe(20)
    expect([...minutesByMark(m, [r], T(d, '23:00')).values()]).toEqual([8, 8])
  })
  it('marcar sin empezar suma páginas y no tiempo', () => {
    const s = stats([mark(1, T(d, '21:00')), mark(2, T(d, '21:09'))], [], T(d, '22:00'))
    expect(s.total).toMatchObject({ pages: 8, chapters: 2, minutes: 0, days: 1 }); expect(s.pace.own).toBe(false)
  })
  it('capítulos marcados de golpe al final se miden juntos', () => {
    const r = run('r', ['start', T(d, '21:00')], ['end', T(d, '21:42')])
    const m = [mark(1, T(d, '21:40'), 'r'), mark(2, T(d, '21:40'), 'r'), mark(3, T(d, '21:40'), 'r')] // 18 páginas en 40 min
    const p = paceOf(m, [r], T(d, '22:00')); expect(p.own).toBe(true); expect(p.value).toBeCloseTo(40 / 18)
  })
  it('un ritmo imposible no entra al promedio', () => {
    const slow = run('r', ['start', T(d, '19:00')], ['end', T(d, '20:20')]), m = [mark(3, T(d, '20:20'), 'r')] // 8 min por página
    expect(paceOf(m, [slow], T(d, '22:00'))).toEqual({ value: PACE.default, own: false })
    expect(stats(m, [slow], T(d, '22:00')).total).toMatchObject({ pages: 10, minutes: 0 })
    const fast = run('q', ['start', T(d, '19:00')], ['end', T(d, '19:02')])
    expect(paceOf([mark(3, T(d, '19:02'), 'q'), mark(4, T(d, '19:02'), 'q')], [fast], T(d, '22:00')).own).toBe(false)
  })
  it('un capítulo leído en dos ratos junta los dos tiempos', () => {
    const a = run('a', ['start', T(d, '21:00')], ['end', T(d, '21:20')]), b = run('b', ['start', T('2027-02-03', '21:00')], ['end', T('2027-02-03', '21:17')])
    const p = paceOf([mark(21, T('2027-02-03', '21:16'), 'b')], [a, b], T('2027-02-03', '22:00')) // 18 páginas, 20 + 16 min
    expect(p.value).toBe(2)
    expect(stats([mark(21, T('2027-02-03', '21:16'), 'b')], [a, b], T('2027-02-03', '22:00')).total).toMatchObject({ minutes: 37, days: 2 })
  })
  it('si olvidaste terminar, pregunta y no cuenta el hueco', () => {
    const r = run('r', ['start', T(d, '21:00')]), m = [mark(1, T(d, '21:08'), 'r')], later = T('2027-02-02', '08:00')
    expect(runState(r, m, T(d, '21:30')).state).toBe('reading')
    expect(runState(r, m, later)).toEqual({ state: 'ask', anchor: m[0].at })
    expect(activeMinutes(r, m, later)).toBe(8)
    // responde "20 minutos": se anota una pausa 20 minutos después de lo último que tocó
    const fixed = { ...r, events: [...r.events, { id: 'x', kind: 'pause' as const, at: T(d, '21:28'), typed: true }] }
    expect(runState(fixed, m, later).state).toBe('paused'); expect(activeMinutes(fixed, m, later)).toBe(28)
  })
  it('desmarcar corrige los totales', () => {
    const m = [mark(1, T(d, '21:08')), { ...mark(2, T(d, '21:16')), undoneAt: T(d, '21:17') }]
    expect(stats(m, [], T(d, '22:00')).total).toMatchObject({ pages: 4, chapters: 1 })
  })
  it('separa día, semana y mes', () => {
    const m = [mark(1, T('2027-01-31', '21:00')), mark(2, T('2027-02-01', '21:00')), mark(3, T('2027-02-03', '21:00'))], s = stats(m, [], T('2027-02-03', '22:00'))
    expect([s.today.pages, s.week.pages, s.month.pages, s.total.pages]).toEqual([10, 14, 14, 18])
    expect(s.daily).toHaveLength(14); expect(s.daily[13].pages).toBe(10)
  })
})
