import { buildApp } from './app.ts'
import { loadConfig } from './config.ts'
import { assertProjectDatabase } from './database-guard.ts'
import { createPool } from './db.ts'

const config = loadConfig('dev')
const pool = createPool(config.db, 'app')

const client = await pool.connect()
try {
  await assertProjectDatabase(client, config.db, 'app')
} finally {
  client.release()
}

const app = await buildApp({ config, pool })

const shutdown = async () => {
  await app.close()
  await pool.end()
  process.exit(0)
}
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)

await app.listen({ host: config.api.host, port: config.api.port })
