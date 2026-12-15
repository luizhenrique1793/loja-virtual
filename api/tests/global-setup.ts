// Antes dos testes: confirma que o banco de testes tem o marcador lojax:testes-descartavel e aplica as
// migrações pendentes nele. Nunca apaga nem recria o banco.
import { loadConfig } from '../src/config.ts'
import { createPool } from '../src/db.ts'
import { migrate } from '../src/migrations.ts'

export default async function setup() {
  const config = loadConfig('test')
  if (!config.db.ownerPassword || !config.db.appPassword) {
    throw new Error('Defina TEST_DB_OWNER_PASSWORD e TEST_DB_APP_PASSWORD em api/.env. Para testes sem banco, use npm run test:unit.')
  }
  const pool = createPool(config.db, 'owner', 1)
  const client = await pool.connect()
  try {
    await migrate(client, config.db)
  } finally {
    client.release()
    await pool.end()
  }
}
