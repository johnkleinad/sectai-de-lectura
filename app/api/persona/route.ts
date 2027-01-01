import { APP } from '../../../src/core/app'
import { devDatabase, PERSONA, personaOf } from '../../../src/api/server'

// Solo en desarrollo: elegir como quién ver la app. En producción esta ruta no existe.
const missing = () => new Response('No existe', { status: 404 })
const safe = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
async function people() {
  const url = devDatabase()
  if (!url) return null
  const { localPeople, localPool } = await import('../../../src/api/local')
  return localPeople(localPool(url))
}

export async function GET(req: Request) {
  const all = await people()
  if (!all) return missing()
  const now = personaOf(req)
  const buttons = all.map(p => `<button name="id" value="${safe(p.id)}"${p.id === now ? ' aria-current="true"' : ''}>${safe(p.name)}${p.id === now ? ' (ahora)' : ''}</button>`).join('')
  return new Response(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Persona de prueba · ${safe(APP.name)}</title>
<style>:root{color-scheme:light dark;font:16px system-ui}body{max-width:24rem;margin:2rem auto;padding:0 1rem}form{display:grid;gap:.5rem}button{min-height:44px;font:inherit}</style>
<h1>¿Como quién quieres ver la app?</h1>${all.length ? '' : '<p>No hay personas. Corre <code>npm run seed</code>.</p>'}
<form method="post">${buttons}<button name="id" value="">Sin sesión</button></form></html>`, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
}

export async function POST(req: Request) {
  const all = await people()
  if (!all) return missing()
  const id = String((await req.formData()).get('id') ?? '')
  if (id && !all.some(p => p.id === id)) return new Response('Esa persona no existe', { status: 400 })
  return new Response(null, { status: 303, headers: { location: '/', 'set-cookie': `${PERSONA}=${encodeURIComponent(id)}; Path=/; HttpOnly; SameSite=Lax${id ? '' : '; Max-Age=0'}` } })
}
