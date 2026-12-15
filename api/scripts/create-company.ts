// Processo interno de criação de empresa, loja e proprietário (banco de desenvolvimento).
//
// Uso:
//   npm run company:create -- --empresa "Nome" --loja "Nome da loja" --slug cliente \
//     --proprietario "Nome da pessoa" --email pessoa@empresa.com.br [--razao-social "..."] [--documento 00000000000000]
//
// A senha do proprietário é digitada no terminal, sem eco, duas vezes. Ela nunca é aceita por argumento.
import { parseArgs } from 'node:util'
import { storeUrl } from '../src/config.ts'
import { createCompany } from '../src/companies/create-company.ts'
import { createPool } from '../src/db.ts'
import { passwordRules } from '../src/auth/password.ts'
import { ask, askHidden, configFor, run } from './lib/cli.ts'

await run(async () => {
  const { values } = parseArgs({
    options: {
      empresa: { type: 'string' },
      'razao-social': { type: 'string' },
      documento: { type: 'string' },
      loja: { type: 'string' },
      slug: { type: 'string' },
      proprietario: { type: 'string' },
      email: { type: 'string' },
    },
  })
  const config = configFor('dev')

  const companyName = values.empresa ?? (await ask('Nome da empresa: '))
  const storeName = values.loja ?? (await ask('Nome da loja: '))
  const slug = values.slug ?? (await ask(`Endereço da loja (slug, ex.: cliente → cliente.${config.store.baseDomain}): `))
  const ownerName = values.proprietario ?? (await ask('Nome do proprietário: '))
  const ownerEmail = values.email ?? (await ask('E-mail do proprietário: '))

  console.log(passwordRules)
  const ownerPassword = await askHidden('Senha do proprietário: ')
  if ((await askHidden('Repita a senha: ')) !== ownerPassword) throw new Error('As senhas não conferem.')

  const pool = createPool(config.db, 'owner', 1)
  try {
    const created = await createCompany(pool, config.db, {
      companyName, legalName: values['razao-social'], document: values.documento, storeName, slug, ownerName, ownerEmail, ownerPassword,
    })
    console.log('\nEmpresa criada.')
    console.log(`  empresa:      ${created.companyId}`)
    console.log(`  loja:         ${storeUrl(config, slug.trim().toLowerCase())}`)
    console.log(`  proprietário: ${ownerEmail.trim().toLowerCase()}`)
  } finally {
    await pool.end()
  }
})
