import type { Api } from './api'

export const PERSONA = 'sectai_persona'

/** Dirección de la base local, o null si no toca usarla. En producción siempre es null, aunque exista la variable. */
export const devDatabase = () =>
  process.env.NODE_ENV === 'production' || process.env.AMPLIFY_BACKEND_URL ? null : process.env.DATABASE_URL || null

export const personaOf = (req: Request) => {
  const c = req.headers.get('cookie')?.split(/; */).find(x => x.startsWith(`${PERSONA}=`))
  try { return c ? decodeURIComponent(c.slice(PERSONA.length + 1)) : null } catch { return null }
}

/** El `Api` de quien hace la petición, o null si no hay sesión. */
export async function apiFor(req: Request): Promise<Api | null> {
  const url = devDatabase()
  if (url) {
    const id = personaOf(req)
    if (!id) return null
    const { localApi, localPeople, localPool } = await import('./local')
    const pool = localPool(url)
    return (await localPeople(pool)).some(p => p.id === id) ? localApi(pool, id) : null
  }
  // Con Amplify, aquí va `amplifyApi(cliente)` con la sesión de la persona. El inicio de sesión es el issue 3:
  // mientras no exista, nadie tiene sesión.
  return null
}
