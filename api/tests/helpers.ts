import { loadConfig, type Config } from '../src/config.ts'
import { createCompany, type CreatedCompany } from '../src/companies/create-company.ts'
import { assertProjectDatabase } from '../src/database-guard.ts'
import { createPool, type Pool } from '../src/db.ts'
import { hashPassword } from '../src/auth/password.ts'

export const password = 'senha-de-teste-123'

export function testConfig(): Config {
  const config = loadConfig('test')
  return { ...config, api: { ...config.api, logLevel: 'silent', trustProxy: false } }
}

export function testPools(config: Config) {
  return { owner: createPool(config.db, 'owner', 2), app: createPool(config.db, 'app', 4) }
}

/**
 * Limpa as tabelas do banco de testes. Só roda depois de confirmar o marcador lojax:testes-descartavel
 * e o usuário owner de testes. Não apaga o banco nem o esquema.
 */
export async function resetDatabase(owner: Pool, config: Config) {
  const client = await owner.connect()
  try {
    await assertProjectDatabase(client, config.db, 'owner')
    if (config.db.marker !== 'lojax:testes-descartavel') throw new Error('Limpeza permitida apenas no banco de testes.')
    await client.query('TRUNCATE lojax.sessions, lojax.users, lojax.store_domains, lojax.stores, lojax.companies')
  } finally {
    client.release()
  }
}

export interface SeededCompany extends CreatedCompany {
  slug: string
  ownerEmail: string
}

export async function seedCompany(owner: Pool, config: Config, slug: string): Promise<SeededCompany> {
  const ownerEmail = `dono@${slug}.example.com`
  const created = await createCompany(owner, config.db, {
    companyName: `Empresa ${slug}`, storeName: `Loja ${slug}`, slug, ownerName: `Dono ${slug}`, ownerEmail, ownerPassword: password,
  })
  return { ...created, slug, ownerEmail }
}

/** Grava como owner, com a empresa definida na transação (as políticas RLS valem também para o owner). */
export async function asOwner<T>(owner: Pool, companyId: string, sql: string, params: unknown[] = []) {
  const client = await owner.connect()
  try {
    await client.query('BEGIN')
    await client.query(`SELECT set_config('app.company_id', $1, true)`, [companyId])
    const result = await client.query<T & Record<string, unknown>>(sql, params)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

export async function addUser(owner: Pool, companyId: string, user: { email: string; role: string; status?: string; permissions?: object }) {
  const hash = user.status === 'convidado' ? null : await hashPassword(password)
  const result = await asOwner<{ id: string }>(owner, companyId,
    `INSERT INTO lojax.users (company_id, email, name, password_hash, role, permissions, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [companyId, user.email, user.email.split('@')[0], hash, user.role, user.permissions ? JSON.stringify(user.permissions) : null, user.status ?? 'ativo'],
  )
  return result.rows[0].id as string
}
