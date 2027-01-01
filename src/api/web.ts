import type { Home } from '../core/types'
import type { Api } from './api'
import { ApiError, GENERAL } from './error'

export const ROUTE = '/api/club'

/** `Api` para las pantallas: habla con la ruta del servidor, que decide qué base hay detrás. */
export function webApi(send: typeof fetch = (...a) => fetch(...a)): Api {
  const ask = async (init?: RequestInit): Promise<Home> => {
    let r: Response
    try { r = await send(ROUTE, init) } catch (e) { throw new ApiError('No hay conexión con el servidor. Revisa tu internet.', 0, e) }
    const body = await r.json().catch(() => null)
    if (!r.ok || !body) throw new ApiError(typeof body?.error === 'string' ? body.error : GENERAL, r.ok ? 500 : r.status)
    return body
  }
  return {
    home: () => ask(),
    call: (op, args) => ask({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op, args }) }),
  }
}
