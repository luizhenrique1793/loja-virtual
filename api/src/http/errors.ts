import type { FastifyError, FastifyInstance } from 'fastify'
import { ZodError } from 'zod'

export class HttpError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message)
  }
}

/** Formato único de erro: { error: { code, message } }. Detalhes internos ficam só no log. */
export function registerErrorHandler(app: FastifyInstance) {
  app.setErrorHandler((error: FastifyError | HttpError | ZodError, request, reply) => {
    if (error instanceof HttpError) {
      return reply.status(error.status).send({ error: { code: error.code, message: error.message } })
    }
    if (error instanceof ZodError) {
      return reply.status(400).send({ error: { code: 'dados_invalidos', message: 'Confira os dados enviados.', fields: error.issues.map((issue) => issue.path.join('.')) } })
    }
    if ('statusCode' in error && typeof error.statusCode === 'number' && error.statusCode < 500) {
      return reply.status(error.statusCode).send({ error: { code: 'requisicao_invalida', message: 'Requisição inválida.' } })
    }
    request.log.error(error)
    return reply.status(500).send({ error: { code: 'erro_interno', message: 'Não foi possível concluir a operação.' } })
  })

  app.setNotFoundHandler((_request, reply) => reply.status(404).send({ error: { code: 'nao_encontrado', message: 'Endereço não encontrado.' } }))
}
