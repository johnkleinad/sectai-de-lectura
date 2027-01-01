import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import pg from 'pg'
import { localApi, openPool } from '../src/api/local'
import { addDays, localDay } from '../src/core/dates'
import { placeMeetings, splitSessions } from '../src/core/plan'
import { ZARCO } from '../src/core/sample'

export const DEV_URL = 'postgres://postgres@127.0.0.1:5544/club_dev'
/** Personas inventadas. Ana organiza. */
export const PEOPLE = [{ id: 'ana', name: 'Ana' }, { id: 'eva', name: 'Eva' }, { id: 'luis', name: 'Luis' }, { id: 'marta', name: 'Marta' }]

/** Borra la base de esa dirección y la crea de nuevo con las migraciones. Solo acepta bases de esta computadora. */
export async function createDb(url: string) {
  const at = new URL(url), name = decodeURIComponent(at.pathname.slice(1))
  if (process.env.NODE_ENV === 'production' || !['127.0.0.1', 'localhost', '[::1]'].includes(at.hostname) || !/^club_\w+$/.test(name))
    throw new Error('Esto borra la base: solo corre en tu computadora y con una base que se llame club_algo')
  const root = Object.assign(new URL(url), { pathname: '/postgres' }).href
  const connect = async () => { const c = new pg.Client(root); await c.connect(); return c }
  const admin = await connect().catch(() => { execFileSync('bash', ['db/local.sh'], { stdio: ['ignore', 'ignore', 'inherit'] }); return connect() })
  try {
    await admin.query(`drop database if exists ${name} with (force)`)
    await admin.query(`create database ${name}`)
  } finally { await admin.end() }
  const pool = openPool(url)
  try { for (const f of ['db/shim.sql', ...readdirSync('migrations').sort().map(f => `migrations/${f}`)]) await pool.query(readFileSync(f, 'utf8')) }
  catch (e) { await pool.end(); throw e }
  return pool
}

/** Un club, un libro a medio leer y cuatro personas. Las fechas salen de hoy, para que siempre haya algo que leer. */
export async function seed(pool: pg.Pool) {
  const as = (id: string) => localApi(pool, id)
  for (const p of PEOPLE) {
    await pool.query('insert into auth."user" (id, name, email) values ($1, $2, $3)', [p.id, p.name, `${p.id}@ejemplo.invalid`])
    await as(p.id).call('register', { name: p.name })
  }
  const club = (await as('ana').call('create_club', { name: 'Club de los martes', description: 'Un libro al mes, en persona.', access: 'invite' })).clubs[0]
  for (const id of ['eva', 'luis', 'marta']) await as(id).call('join_code', { code: club.code! })

  const now = new Date(), today = localDay(now), sessions = splitSessions(ZARCO, 12)
  const bookId = (await as('ana').call('create_book', { ...ZARCO, clubId: club.id, sessions, meetings: placeMeetings(sessions, [addDays(today, 12), addDays(today, 26)]) })).clubs[0].book!.id
  await as('ana').call('save_schedule', { days: [1, 3, 5], at: '21:00', minutes: 30, notify: false, pausedUntil: null })
  await as('luis').call('save_schedule', { days: [2, 4], at: '07:30', minutes: 20, notify: false, pausedUntil: null })

  // Cada quien va en un punto distinto: así se ven los comentarios que esperan y los que ya se abrieron.
  for (const [id, upTo] of [['ana', 5], ['luis', 3], ['marta', 1]] as const) for (let chapter = 1; chapter <= upTo; chapter++)
    await as(id).call('mark', { id: randomUUID(), bookId, chapter, runId: null, at: new Date(+now - (upTo - chapter + 1) * 36e5).toISOString() })
  const say = (id: string, chapter: number, body: string, visibility: 'club' | 'me' = 'club') => as(id).call('add_comment', { bookId, chapter, body, visibility })
  await say('ana', 1, 'Me gustó cómo presenta el lugar antes que a las personas.')
  await say('marta', 1, '¿Alguien más tuvo que releer el inicio?')
  await say('luis', 3, 'Quiero hablar de este capítulo en la reunión.')
  await say('ana', 5, 'Aquí cambió mi opinión sobre el libro.')
  await say('ana', 5, 'Nota para mí: preguntar qué edición trae cada quien.', 'me')
  for (const [id, title, author] of [['luis', 'Los de abajo', 'Mariano Azuela'], ['marta', 'Santa', 'Federico Gamboa']] as const) await as(id).call('add_wish', { title, author })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (existsSync('.env.local')) process.loadEnvFile('.env.local')
  const pool = await createDb(process.env.DATABASE_URL || DEV_URL)
  try { await seed(pool) } finally { await pool.end() }
  console.log(`Listo: un club, un libro y ${PEOPLE.length} personas.\nCon "npm run dev" abierto, elige como quién ver la app en http://localhost:3000/api/persona`)
}
