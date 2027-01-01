export const GENERAL = 'Algo falló de nuestro lado. Vuelve a cargar antes de intentarlo otra vez.'
export const NO_SESSION = 'Entra a tu cuenta primero'

/** Un error que se puede enseñar tal cual. `cause` guarda el detalle y nunca sale del servidor. */
export class ApiError extends Error {
  readonly status: number
  constructor(message: string, status: number, cause?: unknown) {
    super(message, { cause })
    this.name = 'ApiError'
    this.status = status
  }
}

/**
 * Traduce un error de PostgreSQL, venga de `pg` o de la API de datos de Amplify: los dos traen `code` y `message`.
 * P0001 es `raise exception`: son los mensajes en español que escribimos en las migraciones.
 */
export function fromDb(e: unknown): ApiError {
  if (e instanceof ApiError) return e
  const { code, message = '' } = (e ?? {}) as { code?: string; message?: string }
  if (code === 'P0001') return new ApiError(message, message === NO_SESSION ? 401 : 400)
  // Las funciones públicas solo las puede correr quien tiene sesión, así que este permiso negado significa que no hay.
  if (code === 'invalid_credential' || (code === '42501' && message.startsWith('permission denied for function')))
    return new ApiError(NO_SESSION, 401, e)
  return new ApiError(GENERAL, 500, e)
}
