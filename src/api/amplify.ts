import { makeApi, type Api } from './api'

/** Lo que se usa del cliente de Amplify Gen 3: `rpc` no lanza, responde `{ data, error }`. */
export interface RpcClient {
  rpc(fn: string, args?: object): PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>
}

/** `Api` sobre la API de datos de Amplify. El cliente ya trae la sesión de la persona; nunca uno con credenciales de AWS, que se salta los permisos. */
export const amplifyApi = (client: RpcClient): Api => makeApi(async (fn, args) => {
  const { data, error } = await client.rpc(fn, args)
  if (error) throw error
  return data
})
