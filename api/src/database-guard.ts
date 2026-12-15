import type pg from 'pg'
import type { DatabaseTarget } from './config.ts'

/**
 * Confirma que a conexão aponta para um banco criado pelo 02-preparar-banco.sql deste projeto:
 * nome esperado, marcador esperado e usuário esperado. Migrações, criação de empresas e limpeza de testes
 * chamam esta verificação antes de qualquer gravação, para nunca agir em bancos de outros sistemas.
 */
export async function assertProjectDatabase(client: pg.PoolClient | pg.Client, db: DatabaseTarget, role: 'owner' | 'app') {
  const { rows } = await client.query<{ database: string; marker: string | null; user: string }>(
    `SELECT current_database() AS database,
            shobj_description(d.oid, 'pg_database') AS marker,
            current_user AS user
     FROM pg_database d
     WHERE d.datname = current_database()`,
  )
  const found = rows[0]
  const expectedUser = role === 'owner' ? db.ownerRole : db.appRole
  const problems: string[] = []
  if (found?.database !== db.database) problems.push(`banco conectado "${found?.database}", esperado "${db.database}"`)
  if (found?.marker !== db.marker) problems.push(`marcador "${found?.marker ?? 'ausente'}", esperado "${db.marker}"`)
  if (found?.user !== expectedUser) problems.push(`usuário "${found?.user}", esperado "${expectedUser}"`)
  if (problems.length) {
    throw new Error(`Operação recusada: o banco não foi reconhecido como banco deste projeto (${problems.join('; ')}).`)
  }
}
