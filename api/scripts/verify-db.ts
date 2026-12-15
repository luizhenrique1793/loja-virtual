// Verificação somente leitura do banco do projeto, pelo túnel SSH.
//
// Uso: npm run db:verificar [-- --banco teste]
//
// 1. Conecta como owner e app e confere banco, marcador e usuário.
// 2. Confere que nenhum dos dois usuários tem atributos elevados.
// 3. Tenta conectar como app e owner em cada um dos outros bancos do servidor: todas as tentativas devem
//    ser recusadas pelo pg_hba.conf. Nenhum comando é executado nesses bancos.
import { parseArgs } from 'node:util'
import pg from 'pg'
import { assertProjectDatabase } from '../src/database-guard.ts'
import { createPool } from '../src/db.ts'
import { configFor, run, targetFrom } from './lib/cli.ts'

await run(async () => {
  const { values } = parseArgs({ options: { banco: { type: 'string' } } })
  const config = configFor(targetFrom(values.banco))
  const db = config.db
  let failures = 0
  const report = (ok: boolean, message: string) => {
    if (!ok) failures++
    console.log(`${ok ? 'OK   ' : 'FALHA'} ${message}`)
  }

  const otherDatabases: string[] = []
  for (const role of ['owner', 'app'] as const) {
    const pool = createPool(db, role, 1)
    try {
      const client = await pool.connect()
      try {
        await client.query('SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY')
        await assertProjectDatabase(client, db, role)
        report(true, `${role}: conectado a ${db.database} com o marcador ${db.marker}`)
        const attrs = await client.query<{ rolsuper: boolean; rolcreatedb: boolean; rolcreaterole: boolean; rolreplication: boolean; rolbypassrls: boolean }>(
          'SELECT rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls FROM pg_roles WHERE rolname = current_user',
        )
        const elevated = Object.entries(attrs.rows[0]).filter(([, value]) => value).map(([key]) => key)
        report(elevated.length === 0, `${role}: sem atributos elevados${elevated.length ? ` (encontrados: ${elevated.join(', ')})` : ''}`)
        if (role === 'app') {
          const owns = await client.query<{ count: string }>(
            `SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'lojax' AND c.relowner = (SELECT oid FROM pg_roles WHERE rolname = current_user)`,
          )
          report(owns.rows[0].count === '0', 'app: não é dono de nenhuma tabela do esquema lojax')
          const others = await client.query<{ datname: string }>(`SELECT datname FROM pg_database WHERE NOT datistemplate AND datallowconn AND datname <> current_database() ORDER BY datname`)
          otherDatabases.push(...others.rows.map((row) => row.datname))
        }
      } finally {
        client.release()
      }
    } finally {
      await pool.end()
    }
  }

  for (const database of otherDatabases) {
    for (const role of ['owner', 'app'] as const) {
      const user = role === 'owner' ? db.ownerRole : db.appRole
      const client = new pg.Client({
        host: db.host, port: db.port, database, user,
        password: role === 'owner' ? db.ownerPassword : db.appPassword,
        ssl: db.ssl ? { rejectUnauthorized: true } : false,
        connectionTimeoutMillis: 10_000,
      })
      try {
        await client.connect()
        report(false, `${user} conseguiu conectar ao banco "${database}". Revise o pg_hba.conf (README, passo 4).`)
      } catch (error) {
        const message = (error as Error).message
        report(/pg_hba\.conf|permission denied|not permitted/i.test(message), `${user} recusado em "${database}" (${message})`)
      } finally {
        await client.end().catch(() => undefined)
      }
    }
  }

  console.log(failures ? `\n${failures} verificação(ões) falharam.` : '\nTodas as verificações passaram.')
  if (failures) process.exitCode = 1
})
