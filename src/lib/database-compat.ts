type RpcErrorLike = {
  code?: string | null
}

/** True when a database RPC is absent or not present in PostgREST's schema cache. */
export function isMissingRpcFunction(error: RpcErrorLike | null | undefined): boolean {
  return error?.code === 'PGRST202' || error?.code === '42883'
}
