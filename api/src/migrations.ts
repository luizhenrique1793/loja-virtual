import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type pg from 'pg'
import type { DatabaseTarget } from './config.ts'
import { assertProjectDatabase } from './database-guard.ts'

const migrationsDir = fileURLToPath(new URL('../migrations/', import.meta.url))

export interface Migration {
  version: string
  file: string
  sql: string
  checksum: string
}

export interface MigrationStatus {
  applied: string[]
  pending: Migration[]
}

export async function readMigrations(): Promise<Migration[]> {
  const files = (await readdir(migrationsDir)).filter((file) => /^\d{4}_[a-z0-9_]+\.sql$/.test(file)).sort()
  return Promise.all(files.map(async (file) => {
    const sql = await readFile(migrationsDir + file, 'utf8')
    return { version: file.slice(0, 4), file, sql, checksum: createHash('sha256').update(sql).digest('hex') }
  }))
}

/** Troca {{app_role}} e {{auth_role}} pelos nomes reais, conferindo que os usuários existem. */
async function render(client: pg.PoolClient, db: DatabaseTarget, sql: string) {
  const roles = { app_role: db.appRole, auth_role: db.authRole }
  const { rows } = await client.query<{ rolname: string }>('SELECT rolname FROM pg_roles WHERE rolname = ANY($1)', [Object.values(roles)])
  const missing = Object.values(roles).filter((role) => !rows.some((row) => row.rolname === role))
  if (missing.length) throw new Error(`Usuários do banco ausentes: ${missing.join(', ')}. Rode o 02-preparar-banco.sql.`)
  return sql.replace(/\{\{(app_role|auth_role)\}\}/g, (_, key: keyof typeof roles) => client.escapeIdentifier(roles[key]))
}

async function ensureTable(client: pg.PoolClient) {
  await client.query(`CREATE TABLE IF NOT EXISTS lojax.schema_migrations (
    version    text PRIMARY KEY,
    file       text NOT NULL,
    checksum   text NOT NULL,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`)
}

export async function migrationStatus(client: pg.PoolClient, db: DatabaseTarget): Promise<MigrationStatus> {
  await assertProjectDatabase(client, db, 'owner')
  const all = await readMigrations()
  const exists = await client.query(`SELECT to_regclass('lojax.schema_migrations') IS NOT NULL AS ok`)
  const applied = exists.rows[0].ok
    ? (await client.query<{ version: string; checksum: string }>('SELECT version, checksum FROM lojax.schema_migrations ORDER BY version')).rows
    : []
  for (const row of applied) {
    const local = all.find((migration) => migration.version === row.version)
    if (!local) throw new Error(`A migração ${row.version} está aplicada no banco, mas não existe em api/migrations.`)
    if (local.checksum !== row.checksum) throw new Error(`A migração ${local.file} foi alterada depois de aplicada. Crie uma nova migração em vez de editar esta.`)
  }
  return { applied: applied.map((row) => row.version), pending: all.filter((migration) => !applied.some((row) => row.version === migration.version)) }
}

/** Aplica as migrações pendentes, cada uma em sua transação. Nunca apaga nem recria o banco. */
export async function migrate(client: pg.PoolClient, db: DatabaseTarget, log: (message: string) => void = () => undefined) {
  await assertProjectDatabase(client, db, 'owner')
  await client.query('BEGIN')
  try {
    // Impede duas execuções simultâneas.
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('lojax.migrations'))`)
    await ensureTable(client)
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  }

  const { pending } = await migrationStatus(client, db)
  for (const migration of pending) {
    await client.query('BEGIN')
    try {
      await client.query(`SELECT pg_advisory_xact_lock(hashtext('lojax.migrations'))`)
      const done = await client.query('SELECT 1 FROM lojax.schema_migrations WHERE version = $1', [migration.version])
      if (done.rowCount) {
        await client.query('ROLLBACK')
        continue
      }
      await client.query(await render(client, db, migration.sql))
      await client.query('INSERT INTO lojax.schema_migrations (version, file, checksum) VALUES ($1, $2, $3)', [migration.version, migration.file, migration.checksum])
      await client.query('COMMIT')
      log(`aplicada ${migration.file}`)
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw new Error(`Falha na migração ${migration.file}: ${(error as Error).message}`, { cause: error })
    }
  }
  return pending.map((migration) => migration.file)
}
