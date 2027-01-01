import type { Api } from './api'
import { ApiError, fromDb, NO_SESSION } from './error'
import { isOp, type Op } from './ops'

const MAX_BODY = 256 * 1024
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

async function readCall(req: Request): Promise<{ op?: unknown; args?: unknown }> {
  // Un formulario de otro sitio no puede mandar este tipo sin permiso, así que no puede actuar en nombre de nadie.
  if (!req.headers.get('content-type')?.startsWith('application/json')) throw new ApiError('La petición debe ser JSON', 415)
  if (Number(req.headers.get('content-length')) > MAX_BODY) throw new ApiError('Es demasiado grande', 413)
  const raw = await req.text()
  if (raw.length > MAX_BODY) throw new ApiError('Es demasiado grande', 413)
  try { return Object(JSON.parse(raw)) } catch { throw new ApiError('La petición no se entiende', 400) }
}

/** GET devuelve el `Home`. POST recibe `{ op, args }`, hace el cambio y devuelve el `Home` actualizado. */
export async function handleClub(req: Request, apiFor: (req: Request) => Promise<Api | null>): Promise<Response> {
  let op: unknown
  try {
    const api = await apiFor(req)
    if (!api) throw new ApiError(NO_SESSION, 401)
    if (req.method === 'GET') return reply(await api.home())
    const c = await readCall(req)
    op = c.op
    // `call` revisa la operación y los argumentos antes de tocar la base.
    return reply(await api.call(c.op as Op, c.args as never))
  } catch (e) {
    const err = fromDb(e)
    if (err.status >= 500) log(req.method === 'GET' ? 'home' : isOp(op) ? op : 'desconocida', err.cause)
    return reply({ error: err.message }, err.status)
  }
}

// Sin argumentos ni `detail`: ahí vienen los comentarios de la gente.
function log(op: string, cause: unknown) {
  while (cause instanceof ApiError && cause.cause) cause = cause.cause
  const { code, message, requestId } = (cause ?? {}) as { code?: string; message?: string; requestId?: string }
  console.error('[api]', JSON.stringify({ op, code, message, requestId }))
}
