// Isolamento entre empresas no banco, conectado como o usuário que a API realmente usa (lojax_test_app).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { withCompany } from '../src/db.ts'
import { asOwner, resetDatabase, seedCompany, testConfig, testPools, type SeededCompany } from './helpers.ts'

const config = testConfig()
const { owner, app } = testPools(config)
let a: SeededCompany
let b: SeededCompany
let bDomainId: string

const denied = { code: '42501' }

beforeAll(async () => {
  await resetDatabase(owner, config)
  a = await seedCompany(owner, config, 'empresa-a')
  b = await seedCompany(owner, config, 'empresa-b')
  const domain = await asOwner<{ id: string }>(owner, b.companyId,
    `INSERT INTO lojax.store_domains (company_id, hostname) VALUES ($1, 'loja-b.example.com') RETURNING id`, [b.companyId])
  bDomainId = domain.rows[0].id as string
})

afterAll(async () => {
  await owner.end()
  await app.end()
})

describe('usuário da API', () => {
  it('é o usuário app de testes, sem atributos elevados', async () => {
    const { rows } = await app.query(`SELECT current_user AS user, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole
                                      FROM pg_roles WHERE rolname = current_user`)
    expect(rows[0]).toEqual({ user: config.db.appRole, rolsuper: false, rolbypassrls: false, rolcreatedb: false, rolcreaterole: false })
  })
})

describe('sem empresa definida', () => {
  it('não lê nenhuma linha', async () => {
    for (const table of ['companies', 'stores', 'store_domains']) {
      const { rowCount } = await app.query(`SELECT id FROM lojax.${table}`)
      expect(rowCount, table).toBe(0)
    }
    const users = await app.query('SELECT id FROM lojax.users')
    expect(users.rowCount).toBe(0)
  })

  it('não grava', async () => {
    await expect(app.query(`INSERT INTO lojax.store_domains (hostname) VALUES ('sem-empresa.example.com')`)).rejects.toThrow()
    await expect(app.query(`INSERT INTO lojax.store_domains (company_id, hostname) VALUES ($1, 'forcado.example.com')`, [a.companyId]))
      .rejects.toMatchObject(denied)
  })
})

describe('leitura', () => {
  it('retorna somente dados da empresa da transação, mesmo sem filtro na consulta', async () => {
    const result = await withCompany(app, a.companyId, async (client) => ({
      companies: (await client.query('SELECT id FROM lojax.companies')).rows.map((row) => row.id),
      stores: (await client.query('SELECT company_id FROM lojax.stores')).rows.map((row) => row.company_id),
      users: (await client.query('SELECT company_id FROM lojax.users')).rows.map((row) => row.company_id),
      domains: (await client.query('SELECT id FROM lojax.store_domains')).rowCount,
    }))
    expect(result.companies).toEqual([a.companyId])
    expect(result.stores).toEqual([a.companyId])
    expect(new Set(result.users)).toEqual(new Set([a.companyId]))
    expect(result.domains).toBe(0)
  })

  it('não encontra registro de outra empresa pelo id', async () => {
    const found = await withCompany(app, a.companyId, async (client) => ({
      store: (await client.query('SELECT id FROM lojax.stores WHERE id = $1', [b.storeId])).rowCount,
      user: (await client.query('SELECT id FROM lojax.users WHERE id = $1', [b.ownerId])).rowCount,
      domain: (await client.query('SELECT id FROM lojax.store_domains WHERE id = $1', [bDomainId])).rowCount,
    }))
    expect(found).toEqual({ store: 0, user: 0, domain: 0 })
  })
})

describe('criação', () => {
  it('grava na empresa da transação sem informar company_id', async () => {
    const row = await withCompany(app, a.companyId, async (client) =>
      (await client.query(`INSERT INTO lojax.store_domains (hostname) VALUES ('loja-a.example.com') RETURNING company_id`)).rows[0])
    expect(row.company_id).toBe(a.companyId)
  })

  it('recusa gravar com company_id de outra empresa', async () => {
    await expect(withCompany(app, a.companyId, (client) =>
      client.query(`INSERT INTO lojax.store_domains (company_id, hostname) VALUES ($1, 'invasao.example.com')`, [b.companyId])))
      .rejects.toMatchObject(denied)
    await expect(withCompany(app, a.companyId, (client) =>
      client.query(`INSERT INTO lojax.users (company_id, email, name, role) VALUES ($1, 'invasor@example.com', 'Invasor', 'administrador')`, [b.companyId])))
      .rejects.toMatchObject(denied)
  })
})

describe('alteração', () => {
  it('não altera registros de outra empresa', async () => {
    const changed = await withCompany(app, a.companyId, async (client) => ({
      store: (await client.query(`UPDATE lojax.stores SET name = 'alterada' WHERE id = $1`, [b.storeId])).rowCount,
      user: (await client.query(`UPDATE lojax.users SET name = 'alterado' WHERE id = $1`, [b.ownerId])).rowCount,
      domain: (await client.query(`UPDATE lojax.store_domains SET is_primary = true WHERE id = $1`, [bDomainId])).rowCount,
    }))
    expect(changed).toEqual({ store: 0, user: 0, domain: 0 })
    const store = await asOwner<{ name: string }>(owner, b.companyId, 'SELECT name FROM lojax.stores WHERE id = $1', [b.storeId])
    expect(store.rows[0].name).toBe('Loja empresa-b')
  })

  it('não move um registro próprio para outra empresa', async () => {
    await expect(withCompany(app, a.companyId, (client) =>
      client.query('UPDATE lojax.stores SET company_id = $1 WHERE id = $2', [b.companyId, a.storeId])))
      .rejects.toMatchObject(denied)
  })

  it('não altera colunas protegidas nem apaga registros', async () => {
    await expect(withCompany(app, a.companyId, (client) =>
      client.query('UPDATE lojax.users SET company_id = $1 WHERE id = $2', [b.companyId, a.ownerId]))).rejects.toMatchObject(denied)
    await expect(withCompany(app, a.companyId, (client) =>
      client.query(`UPDATE lojax.users SET password_hash = 'x' WHERE id = $1`, [a.ownerId]))).rejects.toMatchObject(denied)
    await expect(withCompany(app, a.companyId, (client) =>
      client.query('DELETE FROM lojax.stores WHERE id = $1', [a.storeId]))).rejects.toMatchObject(denied)
  })
})

describe('proteções do usuário app', () => {
  it('não lê senhas nem sessões', async () => {
    await expect(withCompany(app, a.companyId, (client) => client.query('SELECT password_hash FROM lojax.users'))).rejects.toMatchObject(denied)
    await expect(withCompany(app, a.companyId, (client) => client.query('SELECT * FROM lojax.sessions'))).rejects.toMatchObject(denied)
  })

  it('não desliga o isolamento', async () => {
    await expect(withCompany(app, a.companyId, async (client) => {
      await client.query('SET LOCAL row_security = off')
      return client.query('SELECT id FROM lojax.stores')
    })).rejects.toMatchObject(denied)
    await expect(app.query('ALTER TABLE lojax.stores DISABLE ROW LEVEL SECURITY')).rejects.toMatchObject(denied)
  })
})
