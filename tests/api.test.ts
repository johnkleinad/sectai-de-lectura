import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, afterEach, beforeAll, describe, expect, expectTypeOf, it, vi } from 'vitest'
import { GET as personaGet, POST as personaPost } from '../app/api/persona/route'
import { GET, POST } from '../app/api/club/route'
import { createDb, PEOPLE, seed } from '../db/seed'
import { amplifyApi, type RpcClient } from '../src/api/amplify'
import type { Api } from '../src/api/api'
import { GENERAL, NO_SESSION } from '../src/api/error'
import { handleClub } from '../src/api/handler'
import { localApi, openPool } from '../src/api/local'
import { OPS, type Args, type Op } from '../src/api/ops'
import { webApi } from '../src/api/web'
import { ZARCO } from '../src/core/sample'

const DB_URL = `postgres://postgres@127.0.0.1:${process.env.PGPORT_LOCAL ?? 5544}/club_api`
const PAGE = 'http://localhost:3000/api/club', AT = '2026-12-01T18:00:00.000Z'
let pool: pg.Pool
beforeAll(async () => { pool = await createDb(DB_URL); await seed(pool) })
afterAll(() => pool?.end())
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })

/**
 * Imita al cliente de Amplify según su documentación: responde `{ data, error }` sin lanzar, y una función
 * `stable` corre en una transacción de solo lectura. Prueba nuestra traducción, no el servicio real.
 */
const fakeAmplify = (uid: string | null): RpcClient => ({
  async rpc(fn, args) {
    const c = await pool.connect()
    try {
      const { rows } = await c.query(`select provolatile v, proargnames names from pg_proc where oid = to_regproc($1)`, [`public.${fn}`])
      if (!rows[0]) return { data: null, error: { code: 'PGRST202', message: `Could not find the function public.${fn}` } }
      await c.query(rows[0].v === 'v' ? 'begin' : 'begin read only')
      await c.query(`select set_config('app.uid', $1, true)`, [uid ?? ''])
      await c.query(`set local role ${uid ? 'authenticated' : 'anon'}`)
      const names = Object.keys(args ?? {})
      const r = await c.query(`select public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`)}) r`, Object.values(args ?? {}).map(v => JSON.stringify(v)))
      await c.query('commit')
      return { data: r.rows[0].r, error: null }
    } catch (e) {
      await c.query('rollback')
      const { code, message } = e as { code: string; message: string }
      return { data: null, error: { code, message } }
    } finally { c.release() }
  },
})
const viaRoute = (uid: string | null) => webApi((url, init) => handleClub(new Request(new URL(String(url), PAGE), init), async () => (uid ? localApi(pool, uid) : null)))

const kinds: [string, (uid: string | null) => Api][] = [['local', u => localApi(pool, u)], ['Amplify simulado', u => amplifyApi(fakeAmplify(u))], ['pantalla y ruta', viaRoute]]

describe.each(kinds)('Api: %s', (kind, make) => {
  const ana = `${kind}-ana`, luis = `${kind}-luis`, used = new Set<Op>()
  /** Igual que `call`, y anota la operación para saber que ninguna se quedó sin probar. */
  const call = <O extends Op>(uid: string, op: O, args: Args<O>) => { used.add(op); return make(uid).call(op, args) }
  const fails = (p: Promise<unknown>, status: number, message: string | RegExp) =>
    expect(p).rejects.toMatchObject({ name: 'ApiError', status, message: typeof message === 'string' ? message : expect.stringMatching(message) })
  let clubId = ''

  beforeAll(async () => {
    for (const id of [ana, luis]) await pool.query('insert into auth."user" (id, name, email) values ($1, $1, $2)', [id, `${randomUUID()}@ejemplo.invalid`])
  })

  it('un club completo: cada operación llega a la base y devuelve el Home actualizado', async () => {
    expect((await make(ana).home()).me).toBeNull()
    expect((await call(ana, 'register', { name: 'Ana' })).me).toEqual({ id: ana, name: 'Ana' })
    await call(luis, 'register', { name: 'Luis' })

    let h = await call(ana, 'create_club', { name: 'Prueba', access: 'invite' })
    clubId = h.clubs[0].id
    h = await call(ana, 'edit_club', { clubId, name: 'Prueba 2', description: 'x', access: 'open' })
    expect(h.clubs[0]).toMatchObject({ name: 'Prueba 2', access: 'open' })
    const before = h.clubs[0].code
    h = await call(ana, 'new_code', { clubId }); expect(h.clubs[0].code).not.toBe(before)
    expect((await call(luis, 'join_code', { code: h.clubs[0].code! })).clubs).toHaveLength(1)
    expect((await call(luis, 'leave', { clubId })).clubs).toEqual([])
    expect((await call(luis, 'join_open', { clubId })).clubs).toHaveLength(1)
    expect((await call(ana, 'set_role', { clubId, accountId: luis, role: 'organizer' })).clubs[0].members.map(m => m.role)).toEqual(['organizer', 'organizer'])
    await call(ana, 'set_role', { clubId, accountId: luis, role: 'member' })

    const sessions = [{ from: 1, to: 25 }]
    h = await call(ana, 'create_book', { ...ZARCO, clubId, sessions, meetings: [{ date: '2027-02-13', upTo: 25 }] })
    const bookId = h.clubs[0].book!.id
    h = await call(ana, 'set_plan', { clubId, sessions, meetings: [{ date: '2027-02-13', upTo: 10 }, { date: '2027-02-27', upTo: 25 }] })
    expect(h.clubs[0].meetings).toHaveLength(2)
    expect((await call(luis, 'save_edition', { bookId, starts: ZARCO.starts.map(s => s * 2), last: 352 })).clubs[0].edition).toMatchObject({ own: true, last: 352 })
    expect((await call(luis, 'save_schedule', { days: [1, 3], at: '21:00', minutes: 30, notify: true, pausedUntil: null })).schedule).toMatchObject({ days: [1, 3], at: '21:00' })

    const runId = randomUUID()
    await call(luis, 'event', { id: randomUUID(), runId, kind: 'start', at: AT })
    expect((await call(luis, 'mark', { id: randomUUID(), bookId, chapter: 1, runId, at: AT })).marks).toMatchObject([{ chapter: 1, runId, pages: 8 }])
    await call(luis, 'mark', { id: randomUUID(), bookId, chapter: 2, runId: null, at: AT })
    expect((await call(luis, 'unmark', { bookId, chapter: 2, at: AT })).marks.find(m => m.chapter === 2)?.undoneAt).toBe(AT)
    await call(ana, 'mark', { id: randomUUID(), bookId, chapter: 1, runId: null, at: AT })
    await call(luis, 'add_comment', { bookId, chapter: 1, body: `Comilla ' y emoji 📚`, visibility: 'club' })
    h = await call(luis, 'add_comment', { bookId, chapter: 1, body: 'dos', visibility: 'club' })
    const [one, two] = h.clubs[0].comments
    expect(one.body).toBe(`Comilla ' y emoji 📚`)
    await call(ana, 'report', { id: one.id, reason: 'spoiler' })
    await call(ana, 'resolve_report', { id: one.id, action: 'keep' })
    expect((await call(ana, 'resolve_report', { id: one.id, action: 'later', chapter: 2 })).clubs[0].waiting).toEqual([{ chapter: 2, n: 1 }])
    expect((await call(luis, 'delete_comment', { id: one.id })).clubs[0].comments.map(c => c.id)).toEqual([two.id])
    await call(ana, 'make_sheet', { clubId, meeting: 1 })
    expect((await call(ana, 'save_questions', { clubId, meeting: 1, questions: ['¿Qué te sorprendió?'] })).clubs[0].sheets[0]).toMatchObject({ questions: ['¿Qué te sorprendió?'], items: [{ body: 'dos' }] })
    expect((await call(luis, 'share_stats', { clubId, on: true })).clubs[0].shareStats).toBe(true)

    await call(luis, 'add_wish', { title: 'A' }); await call(luis, 'add_wish', { title: 'B', author: 'b', note: 'n' })
    h = await call(luis, 'add_wish', { title: 'C' })
    const ids = h.clubs[0].wishes.map(w => w.id)
    expect((await call(luis, 'remove_wish', { id: ids[2] })).clubs[0].wishes).toHaveLength(2)
    expect((await call(ana, 'support_wish', { id: ids[0], on: true })).clubs[0].wishes[0].support).toEqual([ana])
    await call(ana, 'open_poll', { clubId, wishIds: ids.slice(0, 2) })
    expect((await call(ana, 'vote', { clubId, ord: 2 })).clubs[0].poll).toMatchObject({ state: 'open', mine: 2 })
    expect((await call(ana, 'close_poll', { clubId })).clubs[0].poll?.state).toBe('closed')

    await call(luis, 'spend_ai', { clubId, kind: 'index' })
    await call(luis, 'save_push', { endpoint: `https://ejemplo.invalid/${kind}`, p256dh: 'x', auth: 'y' })
    expect((await call(ana, 'finish_book', { clubId })).clubs[0].book).toBeNull()
    expect((await call(ana, 'remove_member', { clubId, accountId: luis })).clubs[0].members).toHaveLength(1)
    expect([...used].sort()).toEqual(Object.keys(OPS).sort())
  })

  it('los mensajes en español de la base llegan tal cual', async () => {
    await fails(make(ana).call('create_club', { name: ' ', access: 'open' }), 400, 'Falta el nombre')
    await fails(make(luis).call('new_code', { clubId }), 400, 'Solo lo puede hacer quien organiza')
    await fails(make(ana).call('create_book', { ...ZARCO, clubId, starts: ZARCO.starts.map((s, i) => (i === 3 ? null : s)), sessions: [], meetings: [] }), 400, 'Capítulo 4: falta la página')
    await fails(make(ana).call('create_book', { ...ZARCO, clubId, sessions: [{ from: 1, to: 25 }], meetings: [{ date: '', upTo: 25 }] }), 400, 'Falta la fecha de la reunión')
  })
  it('cualquier otro error de la base da un mensaje general, sin detalle', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    // Ese deseo no existe: la base responde en inglés que la fila viola un permiso.
    await fails(make(luis).call('support_wish', { id: randomUUID(), on: true }), 500, GENERAL)
    if (kind === 'pantalla y ruta') expect(log.mock.calls.flat().join()).toMatch(/"op":"support_wish","code":"\w+"/)
  })
  it('rechaza operaciones desconocidas sin tocar la base', async () => {
    for (const op of ['drop_all', 'club_home', 'constructor', '__proto__', 'mark(null); --', 7, null]) await fails(make(ana).call(op as Op, {} as never), 400, 'Operación desconocida')
  })
  it('rechaza argumentos de otro tipo y dice cuál', async () => {
    const wrong = (op: Op, args: unknown, at: string) => fails(make(ana).call(op, args as never), 400, `Dato no válido: ${at}`)
    await wrong('leave', { clubId: 7 }, 'clubId')
    await wrong('leave', null, 'args'); await wrong('leave', [], 'args'); await wrong('leave', {}, 'clubId')
    await wrong('register', { name: 'a\0b' }, 'name')
    await wrong('create_club', { name: 'x', access: 'public' }, 'access')
    await wrong('open_poll', { clubId, wishIds: [randomUUID(), 'x'] }, 'wishIds[2]')
    await wrong('unmark', { bookId: clubId, chapter: 1.5, at: AT }, 'chapter')
    await wrong('unmark', { bookId: clubId, chapter: 2 ** 31, at: AT }, 'chapter')
    for (const at of ['ayer', '2026-12-01', '2026-02-30T10:00:00Z', '2026-12-01T25:00:00Z']) await wrong('unmark', { bookId: clubId, chapter: 1, at }, 'at')
    await wrong('set_plan', { clubId, sessions: [{ from: 1, to: '2' }], meetings: [] }, 'sessions[1].to')
    await wrong('set_plan', { clubId, sessions: [], meetings: [{ date: '2027-02-30', upTo: 1 }] }, 'meetings[1].date')
    await wrong('save_schedule', { days: [1], at: '24:00', minutes: 30, notify: false, pausedUntil: null }, 'at')
    await wrong('resolve_report', { id: clubId, action: 'later' }, 'chapter')
  })
  it('sin sesión no lee ni cambia nada', async () => {
    await fails(make(null).home(), 401, NO_SESSION)
    await fails(make(null).call('create_club', { name: 'x', access: 'open' }), 401, NO_SESSION)
  })
})

describe('operaciones', () => {
  it('la lista es la misma que la de la base', async () => {
    const { rows } = await pool.query(`select substr(proname, 4) op from pg_proc where pronamespace = 'public'::regnamespace and proname like 'do\\_%'`)
    expect(Object.keys(OPS).sort()).toEqual(rows.map(r => r.op).sort())
  })
  it('los argumentos tienen tipo', () => {
    expectTypeOf<Args<'mark'>>().toEqualTypeOf<{ id: string; bookId: string; chapter: number; runId: string | null; at: string }>()
    expectTypeOf<Args<'add_wish'>['note']>().toEqualTypeOf<string | undefined>()
    expectTypeOf<Args<'create_club'>['access']>().toEqualTypeOf<'open' | 'invite'>()
    // @ts-expect-error falta clubId
    const a: Args<'leave'> = {}
    expect(a).toEqual({})
  })
})

describe('ruta del servidor', () => {
  const post = (body: BodyInit, headers: Record<string, string> = { 'content-type': 'application/json' }) =>
    handleClub(new Request(PAGE, { method: 'POST', body, headers }), async () => localApi(pool, 'ana'))
  const read = async (r: Response) => [r.status, (await r.json()).error]

  it('solo acepta JSON entendible y de tamaño razonable', async () => {
    expect(await read(await post('op=leave', { 'content-type': 'application/x-www-form-urlencoded' }))).toEqual([415, 'La petición debe ser JSON'])
    expect(await read(await post('{'))).toEqual([400, 'La petición no se entiende'])
    expect(await read(await post('null'))).toEqual([400, 'Operación desconocida'])
    expect(await read(await post(JSON.stringify({ op: 'register', args: { name: 'x'.repeat(300_000) } })))).toEqual([413, 'Es demasiado grande'])
  })
  it('el detalle de un error queda en el servidor, sin lo que escribió la persona', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const broken: RpcClient = { rpc: async () => ({ data: null, error: { code: '57014', message: 'canceling statement', details: 'mi secreto' } as never }) }
    const r = await handleClub(new Request(PAGE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'register', args: { name: 'mi secreto' } }) }), async () => amplifyApi(broken))
    expect(await r.clone().text()).not.toMatch(/57014|canceling/); expect(await read(r)).toEqual([500, GENERAL])
    expect(log.mock.calls).toEqual([['[api]', '{"op":"register","code":"57014","message":"canceling statement"}']])
  })
  it('si el cambio se guardó y falla la lectura, lo dice', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const half: RpcClient = { rpc: async fn => (fn === 'club_home' ? { data: null, error: { code: 'PGRST003', message: 'timeout' } } : { data: null, error: null }) }
    await expect(amplifyApi(half).call('register', { name: 'x' })).rejects.toThrow(/Tu cambio se guardó/)
  })
  it('sin red, la pantalla recibe un mensaje entendible', async () => {
    await expect(webApi(async () => { throw new TypeError('fetch failed') }).home()).rejects.toThrow('No hay conexión con el servidor. Revisa tu internet.')
    await expect(webApi(async () => new Response('<html>', { status: 502 })).home()).rejects.toMatchObject({ message: GENERAL, status: 502 })
  })
})

describe('persona de prueba', () => {
  const dev = () => { vi.stubEnv('NODE_ENV', 'development'); vi.stubEnv('DATABASE_URL', DB_URL); vi.stubEnv('AMPLIFY_BACKEND_URL', '') }
  const at = (cookie = '') => new Request(PAGE, { headers: { cookie } })
  const pick = (id: string) => personaPost(new Request('http://localhost:3000/api/persona', { method: 'POST', body: new URLSearchParams({ id }) }))
  afterAll(async () => { const g = globalThis as { sectaiPool?: pg.Pool }; await g.sectaiPool?.end(); delete g.sectaiPool })

  it('en desarrollo muestra a las personas inventadas y deja elegir', async () => {
    dev()
    const html = await (await personaGet(at('sectai_persona=eva'))).text()
    for (const p of PEOPLE) expect(html).toContain(p.name)
    expect(html).toContain('Eva (ahora)')
    const r = await pick('luis'), cookie = r.headers.get('set-cookie')!.split(';')[0]
    expect([r.status, cookie]).toEqual([303, 'sectai_persona=luis'])
    expect((await (await GET(at(`otra=1; ${cookie}`))).json()).me).toEqual({ id: 'luis', name: 'Luis' })
    expect((await pick('nadie')).status).toBe(400)
  })
  it('sin persona elegida, o con una que no existe, no hay sesión', async () => {
    dev()
    for (const c of ['', 'sectai_persona=nadie', 'sectai_persona=%E0%A4%A']) expect((await GET(at(c))).status, c).toBe(401)
    expect((await pick('')).headers.get('set-cookie')).toMatch(/Max-Age=0/)
  })
  it('en producción no responde, y la persona elegida no cuenta', async () => {
    dev(); vi.stubEnv('NODE_ENV', 'production')
    expect((await personaGet(at())).status).toBe(404); expect((await pick('ana')).status).toBe(404)
    expect((await GET(at('sectai_persona=ana'))).status).toBe(401)
    expect((await POST(new Request(PAGE, { method: 'POST', headers: { cookie: 'sectai_persona=ana', 'content-type': 'application/json' }, body: '{"op":"register","args":{"name":"x"}}' }))).status).toBe(401)
    expect(() => openPool(DB_URL)).toThrow(/producción/)
  })
  it('con Amplify configurado, la base local no se usa', async () => {
    dev(); vi.stubEnv('AMPLIFY_BACKEND_URL', 'https://ejemplo.invalid')
    expect((await personaGet(at())).status).toBe(404); expect((await GET(at('sectai_persona=ana'))).status).toBe(401)
  })
})

describe('datos de prueba', () => {
  it('un club, un libro y cuatro personas que van en puntos distintos', async () => {
    const h = await localApi(pool, 'eva').home(), c = h.clubs[0]
    expect(h.clubs).toHaveLength(1); expect(c.book?.title).toBe(ZARCO.title); expect(c.members.map(m => m.name)).toEqual(['Ana', 'Eva', 'Luis', 'Marta'])
    expect(c.comments).toEqual([]); expect(c.waiting).toEqual([{ chapter: 1, n: 2 }, { chapter: 3, n: 1 }, { chapter: 5, n: 1 }])
    expect((await localApi(pool, 'ana').home()).clubs[0].comments).toHaveLength(5)
  })
  it('solo borra bases locales que se llamen club_algo', async () => {
    for (const u of ['postgres://x@db.ejemplo.invalid/club_dev', 'postgres://postgres@127.0.0.1:5544/postgres']) await expect(createDb(u)).rejects.toThrow(/solo corre en tu computadora/)
    vi.stubEnv('NODE_ENV', 'production'); await expect(createDb(DB_URL)).rejects.toThrow(/solo corre/)
  })
})
