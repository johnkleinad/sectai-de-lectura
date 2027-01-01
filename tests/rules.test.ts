import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { placeMeetings, splitSessions } from '../src/core/plan'
import { ZARCO } from '../src/core/sample'
import type { Home } from '../src/core/types'
import { freshDb } from './db'

// Personas inventadas. Ana organiza el club uno; Eva organiza el dos, y Luis está en los dos.
const people = ['ana', 'luis', 'marta', 'eva', 'oscar']
const sessions = splitSessions(ZARCO, 12), meetings = placeMeetings(sessions, ['2027-02-13', '2027-02-27'])
const book = (clubId: string, title = ZARCO.title) => ({ clubId, title, author: ZARCO.author, labels: ZARCO.labels, titles: ZARCO.titles, starts: ZARCO.starts, last: ZARCO.last, sessions, meetings })
const NOON = '2027-02-01T18:00:00.000Z'
let db: Awaited<ReturnType<typeof freshDb>>, one = '', two = '', b1 = '', b2 = ''
const home = (u: string): Promise<Home> => db.home(u)
const club = async (u: string, id: string) => (await home(u)).clubs.find(c => c.id === id)!
const mark = (u: string, bookId: string, chapter: number, at = NOON) => db.run(u, 'mark', { id: randomUUID(), bookId, chapter, runId: null, at })
const say = (u: string, bookId: string, chapter: number, body: string, visibility = 'club') => db.run(u, 'add_comment', { bookId, chapter, body, visibility })
const bodies = async (u: string, id: string) => (await club(u, id)).comments.map(c => c.body)

beforeAll(async () => {
  db = await freshDb('club_rules'); db.at(NOON)
  for (const p of people) {
    await db.admin(`insert into auth."user" (id, name, email) values ($1, $1, $1 || '@ejemplo.invalid')`, [p])
    await db.run(p, 'register', { name: p })
  }
  await db.run('ana', 'create_club', { name: 'Uno', description: '', access: 'invite' })
  await db.run('eva', 'create_club', { name: 'Dos', description: '', access: 'open' })
  one = (await home('ana')).clubs[0].id; two = (await home('eva')).clubs[0].id
  const code = (await club('ana', one)).code
  for (const p of ['luis', 'marta']) await db.run(p, 'join_code', { code })
  await db.run('luis', 'join_open', { clubId: two })
  await db.run('ana', 'create_book', book(one)); await db.run('eva', 'create_book', book(two, 'Otro libro'))
  b1 = (await club('ana', one)).book!.id; b2 = (await club('eva', two)).book!.id
})
afterAll(() => db?.close())

describe('clubes separados', () => {
  it('quien no es del club no lo ve ni puede tocar nada', async () => {
    expect((await home('oscar')).clubs).toEqual([])
    for (const t of ['club', 'membership', 'book', 'session', 'meeting', 'edition', 'comment', 'wish', 'poll', 'sheet', 'invite'])
      expect(await db.as('oscar', `select 1 from club.${t}`), t).toEqual([])
    await expect(mark('oscar', b1, 1)).rejects.toThrow()
    await expect(say('oscar', b1, 1, 'hola')).rejects.toThrow()
    await expect(db.run('eva', 'finish_book', { clubId: one })).rejects.toThrow(/organiza/)
  })
  it('alguien en dos clubes no cruza datos de uno a otro', async () => {
    await mark('luis', b2, 1); await say('luis', b2, 1, 'solo para el dos')
    expect(await bodies('luis', two)).toContain('solo para el dos')
    expect(await bodies('luis', one)).not.toContain('solo para el dos')
    await mark('ana', b1, 1)
    expect(await bodies('ana', one)).not.toContain('solo para el dos')
    expect((await home('ana')).clubs.map(c => c.id)).toEqual([one])
  })
  it('un club por invitación no sale en el directorio ni acepta entrar sin código', async () => {
    expect((await home('oscar')).directory.map(d => d.id)).toEqual([two])
    await expect(db.run('oscar', 'join_open', { clubId: one })).rejects.toThrow(/invitación/)
    await expect(db.run('oscar', 'join_code', { code: 'x' })).rejects.toThrow(/invitación/)
    expect((await club('luis', one)).code).toBeNull()
  })
  it('sin cuenta no hay acceso', async () => {
    await expect(db.run(null, 'create_club', { name: 'x', access: 'open' })).rejects.toThrow(/permission denied/)
    await expect(db.as(null, 'select public.club_home()')).rejects.toThrow(/permission denied/)
  })
})

describe('sin spoilers', () => {
  it('un comentario aparece solo cuando lees ese capítulo, y se esconde si lo desmarcas', async () => {
    await mark('ana', b1, 5); await say('ana', b1, 5, 'pasa algo en el V')
    expect(await bodies('luis', one)).not.toContain('pasa algo en el V')
    expect((await club('luis', one)).waiting).toContainEqual({ chapter: 5, n: 1 })
    await mark('luis', b1, 5)
    expect(await bodies('luis', one)).toContain('pasa algo en el V')
    await db.run('luis', 'unmark', { bookId: b1, chapter: 5, at: NOON })
    expect(await bodies('luis', one)).not.toContain('pasa algo en el V')
    expect(await db.as('luis', `select 1 from club.comment where body like '%el V'`)).toEqual([])
  })
  it('los títulos de capítulos no leídos no viajan', async () => {
    const c = (await club('marta', one)).chapters
    expect(c[0]).toEqual({ ord: 1, label: 'I', title: null })
    await expect(db.as('marta', 'select title from club.chapter')).rejects.toThrow(/permission denied/)
  })
  it('no se comenta un capítulo sin leerlo', async () => { await expect(say('marta', b1, 9, 'x')).rejects.toThrow(/Marca el capítulo/) })
  it('una nota privada no la ve nadie más, ni quien organiza', async () => {
    await mark('luis', b1, 1); await say('luis', b1, 1, 'solo mía', 'me')
    expect(await bodies('luis', one)).toContain('solo mía'); expect(await bodies('ana', one)).not.toContain('solo mía')
  })
  it('adelantarse se permite, y lo escrito va a la hoja de la reunión que le toca', async () => {
    await mark('ana', b1, 20); await say('ana', b1, 20, 'voy adelantada')
    await db.run('ana', 'make_sheet', { clubId: one, meeting: 1 }); await db.run('ana', 'make_sheet', { clubId: one, meeting: 2 })
    const sheets = (await club('ana', one)).sheets.map(s => s.items.map(i => i.body))
    expect(sheets[0]).toContain('pasa algo en el V'); expect(sheets[0]).not.toContain('voy adelantada')
    expect(sheets[1]).toEqual(['voy adelantada'])
  })
  it('la hoja se abre para todos el día de la reunión, no antes', async () => {
    expect((await club('luis', one)).sheets).toEqual([])
    db.at('2027-02-13T18:00:00.000Z')
    const s = (await club('luis', one)).sheets
    expect(s.map(x => x.meeting)).toEqual([1]); expect(s[0].items.map(i => i.body)).toContain('pasa algo en el V')
    db.at(NOON)
  })
})

describe('registro de lectura', () => {
  it('reenviar la misma marca no duplica, y las páginas salen de la edición propia', async () => {
    const id = randomUUID(), a = { id, bookId: b1, chapter: 2, runId: null, at: NOON }
    await db.run('marta', 'save_edition', { bookId: b1, starts: ZARCO.starts.map(s => s * 2), last: 352 })
    await db.run('marta', 'mark', a); await db.run('marta', 'mark', a)
    const m = (await home('marta')).marks.filter(x => x.chapter === 2)
    expect(m).toHaveLength(1); expect(m[0].pages).toBe(8)
  })
  it('Empezar, Pausar y Terminar se guardan con la hora del teléfono y solo los ve su dueño', async () => {
    const runId = randomUUID(), ev = (kind: string, at: string) => db.run('marta', 'event', { id: randomUUID(), runId, kind, at })
    await ev('start', '2027-02-01T03:00:00.000Z'); await ev('pause', '2027-02-01T03:10:00.000Z')
    await expect(db.run('marta', 'event', { id: randomUUID(), runId: randomUUID(), kind: 'start', at: NOON })).rejects.toThrow(/abierta/)
    await ev('end', '2027-02-01T03:20:00.000Z')
    const r = (await home('marta')).runs[0]
    expect(r.closed).toBe(true); expect(r.events.map(e => [e.kind, e.at])).toEqual([['start', '2027-02-01T03:00:00.000Z'], ['pause', '2027-02-01T03:10:00.000Z'], ['end', '2027-02-01T03:20:00.000Z']])
    expect(await db.as('ana', 'select 1 from club.reading_run')).toEqual([])
    expect((await home('ana')).marks.every(x => x.bookId === b1)).toBe(true)
    expect(await db.as('ana', `select 1 from club.reading_mark where account_id <> 'ana'`)).toEqual([])
  })
  it('el avance de los demás solo lo ve quien organiza', async () => {
    expect((await club('ana', one)).progress.length).toBe(3); expect((await club('luis', one)).progress).toEqual([])
  })
})

describe('comunidad', () => {
  it('reportar y retirar un comentario', async () => {
    await mark('marta', b1, 5)
    const id = (await club('marta', one)).comments.find(c => c.body === 'pasa algo en el V')!.id
    await db.run('marta', 'report', { id, reason: 'spoiler' })
    expect((await club('luis', one)).reports).toEqual([]); expect((await club('ana', one)).reports).toHaveLength(1)
    await expect(db.run('luis', 'resolve_report', { id, action: 'remove' })).rejects.toThrow(/organiza/)
    await db.run('ana', 'resolve_report', { id, action: 'remove' })
    expect(await bodies('marta', one)).not.toContain('pasa algo en el V')
  })
  it('votación: un voto por persona y nadie ve el de otros', async () => {
    for (const t of ['Libro A', 'Libro B']) await db.run('luis', 'add_wish', { title: t, author: '', note: '' })
    const wishIds = (await club('ana', one)).wishes.map(w => w.id)
    await expect(db.run('luis', 'open_poll', { clubId: one, wishIds })).rejects.toThrow(/organiza/)
    await db.run('ana', 'open_poll', { clubId: one, wishIds })
    await db.run('luis', 'vote', { clubId: one, ord: 1 }); await db.run('luis', 'vote', { clubId: one, ord: 2 })
    expect((await club('ana', one)).poll).toMatchObject({ mine: null, options: [{ n: 0 }, { n: 1 }] })
    expect(await db.as('ana', 'select 1 from club.ballot')).toEqual([])
  })
  it('los usos de IA tienen techo por persona', async () => {
    for (let i = 0; i < 10; i++) await db.run('luis', 'spend_ai', { clubId: one, kind: 'index' })
    await expect(db.run('luis', 'spend_ai', { clubId: one, kind: 'index' })).rejects.toThrow(/Se acabaron/)
  })
  it('a quien sacan del club deja de verlo y no puede volver a entrar', async () => {
    const code = (await club('ana', one)).code
    await db.run('ana', 'remove_member', { clubId: one, accountId: 'marta' })
    expect((await home('marta')).clubs).toEqual([])
    await expect(mark('marta', b1, 7)).rejects.toThrow()
    await expect(db.run('marta', 'join_code', { code })).rejects.toThrow(/No puedes volver/)
  })
  it('al borrar la cuenta se va todo lo suyo y el club pasa a otra persona', async () => {
    await db.admin(`delete from auth."user" where id = 'ana'`)
    for (const t of ['membership', 'comment', 'reading_mark', 'wish']) expect(await db.admin(`select 1 from club.${t} where account_id = 'ana'`), t).toEqual([])
    expect((await club('luis', one)).role).toBe('organizer')
  })
})
