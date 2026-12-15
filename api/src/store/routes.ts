import type { FastifyInstance } from 'fastify'
import { storeUrl, type Config } from '../config.ts'
import { withCompany, type Pool } from '../db.ts'
import { requirePermission } from '../auth/session.ts'
import { HttpError } from '../http/errors.ts'

interface StoreRow {
  id: string
  name: string
  slug: string
  status: string
}

interface DomainRow {
  hostname: string
  verified_at: Date | null
  is_primary: boolean
}

export async function storeRoutes(app: FastifyInstance, { config, pool }: { config: Config; pool: Pool }) {
  // Loja da empresa da sessão. Nenhum identificador de empresa ou de loja vem da requisição.
  app.get('/loja', { preHandler: requirePermission(config, pool, 'configuracoes', 'ver') }, async (request) => {
    const { companyId } = request.auth!
    const result = await withCompany(pool, companyId, async (client) => {
      const store = await client.query<StoreRow>('SELECT id, name, slug, status FROM lojax.stores WHERE company_id = $1', [companyId])
      const domains = await client.query<DomainRow>(
        'SELECT hostname, verified_at, is_primary FROM lojax.store_domains WHERE company_id = $1 ORDER BY hostname',
        [companyId],
      )
      return { store: store.rows[0], domains: domains.rows }
    })
    if (!result.store) throw new HttpError(404, 'nao_encontrado', 'A loja desta empresa ainda não foi configurada.')
    return {
      id: result.store.id,
      name: result.store.name,
      slug: result.store.slug,
      status: result.store.status,
      url: storeUrl(config, result.store.slug),
      customDomains: result.domains.map((domain) => ({ hostname: domain.hostname, verified: Boolean(domain.verified_at), primary: domain.is_primary })),
    }
  })
}
