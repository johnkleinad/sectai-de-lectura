import { ApiError } from './error'

/** Revisa que un valor sea del tipo esperado y lo devuelve ya con ese tipo. Las reglas del club las revisa la base. */
export type Check<T> = (v: unknown, at: string) => T
type Optional<T> = Check<T | undefined> & { optional: true }
export type Out<C> = C extends Check<infer T> ? T : never
type Fields = Record<string, Check<any>>
type OptionalKeys<F> = { [K in keyof F]: F[K] extends { optional: true } ? K : never }[keyof F]
type Flat<T> = { [K in keyof T]: T[K] }
type Shape<F> = Flat<{ [K in Exclude<keyof F, OptionalKeys<F>>]: Out<F[K]> } & { [K in OptionalKeys<F>]?: Out<F[K]> }>

const bad = (at: string): never => { throw new ApiError(`Dato no válido: ${at}`, 400) }
const match = (re: RegExp): Check<string> => (v, at) => (typeof v === 'string' && re.test(v) ? v : bad(at))
const realDay = (d: string) => { const t = new Date(`${d}T00:00:00Z`); return !isNaN(+t) && t.toISOString().startsWith(d) }

// PostgreSQL no acepta el carácter nulo dentro de un texto.
export const text: Check<string> = (v, at) => (typeof v === 'string' && !v.includes('\0') ? v : bad(at))
export const bool: Check<boolean> = (v, at) => (typeof v === 'boolean' ? v : bad(at))
export const int: Check<number> = (v, at) => (Number.isInteger(v) && Math.abs(v as number) < 2 ** 31 ? (v as number) : bad(at))
export const uuid = match(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i)
/** HH:MM, de 00:00 a 23:59. */
export const time = match(/^([01]\d|2[0-3]):[0-5]\d$/)
/** AAAA-MM-DD. Vacío también pasa: la base responde que falta la fecha. */
export const day: Check<string> = (v, at) => (v === '' || (/^\d{4}-\d\d-\d\d$/.test(text(v, at)) && realDay(v as string)) ? (v as string) : bad(at))
/** Momento completo con zona, como lo da `toISOString()`. */
export const moment: Check<string> = (v, at) =>
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,6})?(Z|[+-]\d\d:\d\d)$/.test(text(v, at)) && realDay((v as string).slice(0, 10)) && !isNaN(Date.parse(v as string)) ? (v as string) : bad(at)
export const oneOf = <const T extends string>(...all: T[]): Check<T> => (v, at) => (all.includes(v as T) ? (v as T) : bad(at))
export const nullable = <T>(c: Check<T>): Check<T | null> => (v, at) => (v === null ? null : c(v, at))
export const optional = <T>(c: Check<T>): Optional<T> => Object.assign((v: unknown, at: string) => (v === undefined ? undefined : c(v, at)), { optional: true as const })
export const list = <T>(c: Check<T>): Check<T[]> => (v, at) => (Array.isArray(v) ? v.map((x, i) => c(x, `${at}[${i + 1}]`)) : bad(at))
/** Devuelve solo los campos conocidos: lo demás no llega a la base. */
export const fields = <F extends Fields>(f: F): Check<Shape<F>> => (v, at) => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return bad(at || 'args')
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(f)) {
    const x = f[k]((v as Record<string, unknown>)[k], at ? `${at}.${k}` : k)
    if (x !== undefined) out[k] = x
  }
  return out as Shape<F>
}
