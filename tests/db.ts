import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import pg from 'pg'

/** Crea una base nueva con las migraciones y devuelve una forma de llamarla como cada persona. */
export async function freshDb(name: string) {
  const root = execFileSync('bash', ['db/local.sh'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim()
  const admin = new pg.Client(root)
  await admin.connect()
  await admin.query(`drop database if exists ${name} with (force)`)
  await admin.query(`create database ${name}`)
  await admin.end()
  const pool = new pg.Pool({ connectionString: root.replace(/postgres$/, name), max: 4 })
  const files = ['db/shim.sql', ...readdirSync('migrations').sort().map(f => `migrations/${f}`), 'db/clock.sql']
  for (const f of files) await pool.query(readFileSync(f, 'utf8'))

  let now = ''
  /** Corre SQL con los permisos de una persona, igual que lo haría la API de datos de Amplify. */
  async function as<T = any>(uid: string | null, sql: string, args: unknown[] = []): Promise<T[]> {
    const c = await pool.connect()
    try {
      await c.query('begin')
      await c.query(`select set_config('app.uid', $1, true), set_config('app.now', $2, true)`, [uid ?? '', now])
      await c.query(`set local role ${uid ? 'authenticated' : 'anon'}`)
      const r = await c.query(sql, args)
      await c.query('commit')
      return r.rows
    } catch (e) { await c.query('rollback'); throw e } finally { c.release() }
  }
  return {
    as,
    at: (iso: string) => { now = iso },
    admin: (sql: string, args: unknown[] = []) => pool.query(sql, args).then(r => r.rows),
    home: (uid: string) => as(uid, 'select public.club_home() h').then(r => r[0].h),
    run: (uid: string | null, op: string, a: object = {}) => as(uid, `select public.do_${op}($1::jsonb)`, [JSON.stringify(a)]),
    close: () => pool.end(),
  }
}
