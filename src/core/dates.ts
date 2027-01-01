export const TZ = 'America/Mexico_City'
const f = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
/** Día local de Ciudad de México, como AAAA-MM-DD. */
export const localDay = (iso: string | Date) => f.format(new Date(iso))
export const addDays = (d: string, n: number) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
export const weekday = (d: string) => new Date(d + 'T12:00:00Z').getUTCDay() || 7
export const mondayOf = (d: string) => addDays(d, 1 - weekday(d))
export const diffDays = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5)
/** Días de lectura de `from` a `to`, ambos incluidos. */
export function readingDays(from: string, to: string, days: number[], pausedUntil: string | null = null) {
  const out: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) if (days.includes(weekday(d)) && !(pausedUntil && d < pausedUntil)) out.push(d)
  return out
}
const DAYS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom']
const LONG = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
export const shortDate = (d: string) => `${DAYS[weekday(d) - 1]} ${+d.slice(8)} ${MONTHS[+d.slice(5, 7) - 1]}`
export const dayName = (n: number, long = false) => (long ? LONG : DAYS)[n - 1]
export const clock = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` }
