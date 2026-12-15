import type { FastifyReply, FastifyRequest, preHandlerAsyncHookHandler } from 'fastify'
import type { Config } from '../config.ts'
import type { Pool } from '../db.ts'
import { HttpError } from '../http/errors.ts'
import { allows, effectivePermissions, type AccessLevel, type AccessModule, type Permissions } from './permissions.ts'
import { isTokenShaped, tokenHash } from './tokens.ts'

export interface AuthContext {
  sessionId: string
  userId: string
  /** Empresa da sessão. É a única origem de company_id nas operações do painel. */
  companyId: string
  name: string
  email: string
  role: string
  permissions: Permissions
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthContext | null
  }
}

export const sessionCookieName = (config: Config) => (config.secureCookies ? '__Host-lojax_sessao' : 'lojax_sessao')

export function setSessionCookie(reply: FastifyReply, config: Config, token: string, expiresAt: Date) {
  // Sem atributo Domain: o cookie fica restrito ao endereço do painel e nunca vai para as lojas.
  reply.setCookie(sessionCookieName(config), token, {
    httpOnly: true,
    secure: config.secureCookies,
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  })
}

export function clearSessionCookie(reply: FastifyReply, config: Config) {
  reply.clearCookie(sessionCookieName(config), { httpOnly: true, secure: config.secureCookies, sameSite: 'lax', path: '/' })
}

export const sessionTokenFrom = (request: FastifyRequest, config: Config) => {
  const value = request.cookies[sessionCookieName(config)]
  return isTokenShaped(value) ? value : undefined
}

interface SessionRow {
  session_id: string
  user_id: string
  company_id: string
  user_name: string
  user_email: string
  user_role: string
  user_permissions: unknown
}

export async function resolveSession(pool: Pool, token: string): Promise<AuthContext | null> {
  const { rows } = await pool.query<SessionRow>('SELECT * FROM lojax.auth_resolve_session($1)', [tokenHash(token)])
  const row = rows[0]
  if (!row) return null
  return {
    sessionId: row.session_id,
    userId: row.user_id,
    companyId: row.company_id,
    name: row.user_name,
    email: row.user_email,
    role: row.user_role,
    permissions: effectivePermissions(row.user_role, row.user_permissions),
  }
}

/** Exige sessão válida. Usuário ou empresa desativados perdem o acesso na requisição seguinte. */
export function requireSession(config: Config, pool: Pool): preHandlerAsyncHookHandler {
  return async (request, reply) => {
    const token = sessionTokenFrom(request, config)
    const auth = token ? await resolveSession(pool, token) : null
    if (!auth) {
      if (token) clearSessionCookie(reply, config)
      throw new HttpError(401, 'nao_autenticado', 'Entre novamente para continuar.')
    }
    request.auth = auth
  }
}

/** Exige sessão e o nível de permissão da área. */
export function requirePermission(config: Config, pool: Pool, module: AccessModule, level: Exclude<AccessLevel, 'nenhum'>): preHandlerAsyncHookHandler {
  const session = requireSession(config, pool)
  return async function (request, reply) {
    await session.call(this, request, reply)
    if (!allows(request.auth!.permissions, module, level)) {
      throw new HttpError(403, 'sem_permissao', 'Seu perfil não permite esta operação.')
    }
  }
}
