import type { Home } from '../core/types'
import { ApiError, fromDb } from './error'
import { checkCall, type Args, type Op } from './ops'

/** Lo único que conocen las pantallas. Todo lo que falla llega como `ApiError`, con un mensaje que se puede enseñar. */
export interface Api {
  home(): Promise<Home>
  /** Hace un cambio y devuelve todo ya actualizado. */
  call<O extends Op>(op: O, args: Args<O>): Promise<Home>
}

/** Llama a una función del esquema `public` con la sesión de una persona. */
export type Rpc = (fn: string, args?: { a: object }) => Promise<unknown>

/** Arma un `Api` sobre cualquier forma de llamar a la base. */
export function makeApi(rpc: Rpc): Api {
  const run: Rpc = async (fn, args) => { try { return await rpc(fn, args) } catch (e) { throw fromDb(e) } }
  const home = () => run('club_home') as Promise<Home>
  return {
    home,
    async call(op, args) {
      const c = checkCall(op, args)
      await run(`do_${c.op}`, { a: c.args })
      try { return await home() } catch (e) {
        throw new ApiError('Tu cambio se guardó, pero no pudimos actualizar la pantalla. Vuelve a cargarla.', 500, e)
      }
    },
  }
}
