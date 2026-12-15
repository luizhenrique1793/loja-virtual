// Uso:
//   npm run migrate -- --verificar              lista as migrações pendentes no banco de desenvolvimento
//   npm run migrate                             aplica as pendentes no banco de desenvolvimento
//   npm run migrate -- --banco teste            aplica no banco de testes
//
// Conecta como lojax_<env>_owner e só age em banco com o marcador criado pelo 02-preparar-banco.sql.
// Nunca apaga nem recria bancos.
import { parseArgs } from 'node:util'
import { createPool } from '../src/db.ts'
import { migrate, migrationStatus } from '../src/migrations.ts'
import { configFor, run, targetFrom } from './lib/cli.ts'

await run(async () => {
  const { values } = parseArgs({ options: { banco: { type: 'string' }, verificar: { type: 'boolean', default: false } } })
  const config = configFor(targetFrom(values.banco))
  const pool = createPool(config.db, 'owner', 1)
  const client = await pool.connect()
  try {
    if (values.verificar) {
      const status = await migrationStatus(client, config.db)
      console.log(`Banco ${config.db.database}: ${status.applied.length} aplicada(s).`)
      console.log(status.pending.length ? `Pendentes:\n  ${status.pending.map((item) => item.file).join('\n  ')}` : 'Nenhuma migração pendente.')
      return
    }
    const applied = await migrate(client, config.db, (message) => console.log(message))
    console.log(applied.length ? `Banco ${config.db.database}: ${applied.length} migração(ões) aplicada(s).` : `Banco ${config.db.database}: nada a aplicar.`)
  } finally {
    client.release()
    await pool.end()
  }
})
