import cookie from '@fastify/cookie'
import Fastify from 'fastify'
import type { Config } from './config.ts'
import type { Pool } from './db.ts'
import { authRoutes, type AuthRoutesOptions } from './auth/routes.ts'
import { registerErrorHandler } from './http/errors.ts'
import { panelOriginGuard } from './http/origin.ts'
import { storeRoutes } from './store/routes.ts'

export interface AppDependencies {
  config: Config
  /** Pool do usuário app (lojax_<env>_app). A API nunca conecta como owner. */
  pool: Pool
  loginLimits?: AuthRoutesOptions['limits']
}

export async function buildApp({ config, pool, loginLimits }: AppDependencies) {
  const app = Fastify({
    logger: config.api.logLevel === 'silent' ? false : { level: config.api.logLevel, redact: ['req.headers.cookie', 'req.headers.authorization'] },
    trustProxy: config.api.trustProxy,
    bodyLimit: 1_048_576,
  })

  app.decorateRequest('auth', null)
  await app.register(cookie)
  registerErrorHandler(app)
  app.addHook('onRequest', panelOriginGuard(config))
  app.addHook('onSend', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store')
    reply.header('X-Content-Type-Options', 'nosniff')
  })

  app.get('/api/health', async () => {
    await pool.query('SELECT 1')
    return { ok: true }
  })

  await app.register(authRoutes, { prefix: '/api/admin/auth', config, pool, limits: loginLimits })
  await app.register(storeRoutes, { prefix: '/api/admin', config, pool })

  return app
}
