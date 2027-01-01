import pg from 'pg'
import { makeApi, type Api } from './api'

// Solo para desarrollo y pruebas: una conexión directa puede hacerse pasar por cualquiera.
const held = globalThis as { sectaiPool?: pg.Pool }
/** Una sola conexión compartida, aunque Next.js recargue el módulo al editar. */
export const localPool = (url: string) => (held.sectaiPool ??= openPool(url))
export function openPool(url: string) {
  if (process.env.NODE_ENV === 'production') throw new Error('La conexión directa a la base no se usa en producción')
  const pool = new pg.Pool({ connectionString: url, max: 4, connectionTimeoutMillis: 3000 })
  pool.on('error', e => console.error('[base local]', e.message))
  return pool
}

/** `Api` sobre la base local. Entra como `authenticated` con la persona dada, o como `anon` si no hay. */
export const localApi = (pool: pg.Pool, uid: string | null): Api => makeApi(async (fn, args) => {
  const c = await pool.connect()
  try {
    await c.query('begin')
    await c.query(`select set_config('app.uid', $1, true)`, [uid ?? ''])
    await c.query(`set local role ${uid ? 'authenticated' : 'anon'}`)
    const r = await c.query(`select public.${pg.escapeIdentifier(fn)}(${args ? '$1::jsonb' : ''}) r`, args && [JSON.stringify(args.a)])
    await c.query('commit')
    return r.rows[0].r
  } catch (e) { await c.query('rollback').catch(() => {}); throw e } finally { c.release() }
})

export const localPeople = (pool: pg.Pool): Promise<{ id: string; name: string }[]> =>
  pool.query('select id, name from auth."user" order by name, id').then(r => r.rows)
