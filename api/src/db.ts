import pg from 'pg'
import type { DatabaseTarget } from './config.ts'

export type Pool = pg.Pool
export type PoolClient = pg.PoolClient

type Role = 'owner' | 'app'

/** Pool de conexões de um dos usuários do banco do projeto. A API usa somente o usuário app. */
export function createPool(db: DatabaseTarget, role: Role, max = db.poolMax): pg.Pool {
  const user = role === 'owner' ? db.ownerRole : db.appRole
  const password = role === 'owner' ? db.ownerPassword : db.appPassword
  if (!password) {
    const variable = `${db.marker === 'lojax:testes-descartavel' ? 'TEST_' : ''}DB_${role.toUpperCase()}_PASSWORD`
    throw new Error(`Defina ${variable} em api/.env para conectar como ${user}.`)
  }
  return new pg.Pool({
    host: db.host,
    port: db.port,
    database: db.database,
    user,
    password,
    max,
    ssl: db.ssl ? { rejectUnauthorized: true } : false,
    application_name: `lojax-api-${role}`,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
  })
}

/**
 * Executa `work` em uma transação com a empresa definida. Todas as consultas de negócio passam por aqui:
 * as políticas RLS usam esse valor para leitura, criação e alteração.
 * `companyId` vem sempre da sessão autenticada (painel) ou do domínio resolvido no servidor (loja).
 */
export async function withCompany<T>(pool: pg.Pool, companyId: string, work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query(`SELECT set_config('app.company_id', $1, true)`, [companyId])
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

/** Código SQLSTATE de um erro do PostgreSQL, quando houver. */
export const sqlState = (error: unknown) =>
  typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : undefined
