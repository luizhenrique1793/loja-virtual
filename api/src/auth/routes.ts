import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { storeUrl, type Config } from '../config.ts'
import { sqlState, withCompany, type Pool } from '../db.ts'
import { HttpError } from '../http/errors.ts'
import { verifyPassword } from './password.ts'
import { AttemptLimiter } from './rate-limit.ts'
import { clearSessionCookie, requireSession, sessionTokenFrom, setSessionCookie } from './session.ts'
import { newSessionToken, tokenHash } from './tokens.ts'

const loginBody = z.object({
  email: z.string().trim().toLowerCase().max(254),
  password: z.string().min(1).max(256),
})

const invalidLogin = () => new HttpError(401, 'login_invalido', 'E-mail ou senha incorretos, ou acesso desativado.')

interface LoginRow {
  user_id: string
  company_id: string
  password_hash: string | null
  user_status: string
  company_status: string
}

export interface AuthRoutesOptions {
  config: Config
  pool: Pool
  /** Limites de tentativas (ajustáveis nos testes). */
  limits?: { perIp: number; perEmail: number; windowMs: number }
}

export async function authRoutes(app: FastifyInstance, { config, pool, limits }: AuthRoutesOptions) {
  const window = limits?.windowMs ?? 15 * 60_000
  const byIp = new AttemptLimiter(limits?.perIp ?? 30, window)
  const byEmail = new AttemptLimiter(limits?.perEmail ?? 8, window)
  app.addHook('onClose', async () => { byIp.close(); byEmail.close() })

  // O login não tem empresa: encontra o usuário pelo e-mail, único na plataforma, por meio da função
  // lojax.auth_find_login. A empresa da sessão vem do cadastro do usuário, nunca da requisição.
  app.post('/login', async (request, reply) => {
    const { email, password } = loginBody.parse(request.body)
    const ipKey = `ip:${request.ip}`
    const emailKey = `email:${email}`
    if (byIp.blocked(ipKey) || byEmail.blocked(emailKey)) {
      throw new HttpError(429, 'muitas_tentativas', 'Muitas tentativas. Aguarde alguns minutos e tente novamente.')
    }
    byIp.record(ipKey)

    const { rows } = await pool.query<LoginRow>('SELECT * FROM lojax.auth_find_login($1)', [email])
    const user = rows[0]
    const passwordOk = await verifyPassword(user?.password_hash, password)
    if (!user || !passwordOk || user.user_status !== 'ativo' || user.company_status !== 'ativa') {
      byEmail.record(emailKey)
      throw invalidLogin()
    }

    const token = newSessionToken()
    let session: { session_id: string; expires_at: Date }
    try {
      const created = await pool.query<{ session_id: string; expires_at: Date }>(
        'SELECT session_id, expires_at FROM lojax.auth_create_session($1, $2, $3::interval, $4::inet, $5)',
        [user.user_id, tokenHash(token), `${config.sessionTtlHours} hours`, request.ip, request.headers['user-agent'] ?? null],
      )
      session = created.rows[0]
    } catch (error) {
      // Usuário ou empresa desativados entre a conferência da senha e a criação da sessão.
      if (sqlState(error) === '28000') throw invalidLogin()
      throw error
    }

    byEmail.clear(emailKey)
    setSessionCookie(reply, config, token, session.expires_at)
    return reply.status(200).send({ expiresAt: session.expires_at })
  })

  app.post('/logout', async (request, reply) => {
    const token = sessionTokenFrom(request, config)
    if (token) await pool.query('SELECT lojax.auth_revoke_session($1)', [tokenHash(token)])
    clearSessionCookie(reply, config)
    return reply.status(204).send()
  })

  // Usuário, permissões, empresa e loja da sessão. A consulta roda com a empresa da sessão (RLS).
  app.get('/me', { preHandler: requireSession(config, pool) }, async (request) => {
    const auth = request.auth!
    const company = await withCompany(pool, auth.companyId, async (client) => {
      const { rows } = await client.query<{ id: string; name: string; store_name: string | null; store_slug: string | null }>(
        `SELECT c.id, c.name, s.name AS store_name, s.slug AS store_slug
         FROM lojax.companies c
         LEFT JOIN lojax.stores s ON s.company_id = c.id
         WHERE c.id = $1`,
        [auth.companyId],
      )
      return rows[0]
    })
    if (!company) throw new HttpError(401, 'nao_autenticado', 'Entre novamente para continuar.')
    return {
      user: { id: auth.userId, name: auth.name, email: auth.email, role: auth.role, permissions: auth.permissions },
      company: { id: company.id, name: company.name },
      store: company.store_slug
        ? { name: company.store_name, slug: company.store_slug, url: storeUrl(config, company.store_slug) }
        : null,
    }
  })
}
