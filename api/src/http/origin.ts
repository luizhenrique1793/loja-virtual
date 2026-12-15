import type { onRequestAsyncHookHandler } from 'fastify'
import type { Config } from '../config.ts'
import { HttpError } from './errors.ts'

const unsafe = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/**
 * Operações que alteram dados no painel só são aceitas quando vêm do próprio painel (cabeçalho Origin).
 * Complementa o SameSite=Lax do cookie contra requisições forjadas por outros sites.
 */
export function panelOriginGuard(config: Config): onRequestAsyncHookHandler {
  return async (request) => {
    if (!unsafe.has(request.method) || !request.url.startsWith('/api/admin/')) return
    if (request.headers.origin !== config.panelOrigin) {
      throw new HttpError(403, 'origem_recusada', 'Origem da requisição não autorizada.')
    }
  }
}
