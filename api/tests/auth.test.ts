// Login, sessão e permissões pela API, com o pool do usuário app de testes.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app.ts'
import { createCompany } from '../src/companies/create-company.ts'
import { addUser, asOwner, password, resetDatabase, seedCompany, testConfig, testPools, type SeededCompany } from './helpers.ts'

const config = testConfig()
const { owner, app: pool } = testPools(config)
const origin = { origin: config.panelOrigin }
let server: FastifyInstance
let a: SeededCompany
let b: SeededCompany
let suspended: SeededCompany

beforeAll(async () => {
  await resetDatabase(owner, config)
  a = await seedCompany(owner, config, 'empresa-a')
  b = await seedCompany(owner, config, 'empresa-b')
  suspended = await seedCompany(owner, config, 'empresa-c')
  await addUser(owner, a.companyId, { email: 'atendimento@empresa-a.example.com', role: 'atendimento' })
  await addUser(owner, a.companyId, { email: 'admin@empresa-a.example.com', role: 'administrador' })
  await addUser(owner, a.companyId, { email: 'inativo@empresa-a.example.com', role: 'administrador', status: 'inativo' })
  await addUser(owner, a.companyId, { email: 'convidado@empresa-a.example.com', role: 'administrador', status: 'convidado' })
  await addUser(owner, a.companyId, { email: 'limite@empresa-a.example.com', role: 'administrador' })
  server = await buildApp({ config, pool, loginLimits: { perIp: 1_000, perEmail: 3, windowMs: 60_000 } })
})

afterAll(async () => {
  await server.close()
  await owner.end()
  await pool.end()
})

async function login(email: string, secret = password) {
  return server.inject({ method: 'POST', url: '/api/admin/auth/login', headers: origin, payload: { email, password: secret } })
}

async function sessionCookie(email: string) {
  const response = await login(email)
  expect(response.statusCode).toBe(200)
  const cookie = response.cookies[0]
  return `${cookie.name}=${cookie.value}`
}

const get = (url: string, cookie?: string) => server.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} })

describe('login', () => {
  it('cria sessão com cookie protegido e identifica a empresa pelo usuário', async () => {
    const response = await login(a.ownerEmail.toUpperCase())
    expect(response.statusCode).toBe(200)
    const cookie = response.cookies[0]
    expect(cookie.httpOnly).toBe(true)
    expect(cookie.sameSite).toBe('Lax')
    expect(cookie.path).toBe('/')
    expect(cookie.domain).toBeUndefined()

    const me = await get('/api/admin/auth/me', `${cookie.name}=${cookie.value}`)
    expect(me.statusCode).toBe(200)
    expect(me.json()).toMatchObject({
      user: { email: a.ownerEmail, role: 'proprietario', permissions: { usuarios: 'editar' } },
      company: { id: a.companyId },
      store: { slug: 'empresa-a', url: expect.stringContaining('empresa-a.') },
    })
  })

  it('responde igual para senha errada e e-mail inexistente', async () => {
    const wrong = await login(b.ownerEmail, 'senha-errada-123')
    const unknown = await login('ninguem@example.com')
    expect(wrong.statusCode).toBe(401)
    expect(unknown.statusCode).toBe(401)
    expect(wrong.json()).toEqual(unknown.json())
  })

  it('recusa usuário inativo, convite pendente e empresa suspensa', async () => {
    expect((await login('inativo@empresa-a.example.com')).statusCode).toBe(401)
    expect((await login('convidado@empresa-a.example.com')).statusCode).toBe(401)
    const cookie = await sessionCookie(suspended.ownerEmail)
    await asOwner(owner, suspended.companyId, `UPDATE lojax.companies SET status = 'suspensa' WHERE id = $1`, [suspended.companyId])
    expect((await get('/api/admin/auth/me', cookie)).statusCode).toBe(401)
    expect((await login(suspended.ownerEmail)).statusCode).toBe(401)
  })

  it('exige a origem do painel', async () => {
    const response = await server.inject({ method: 'POST', url: '/api/admin/auth/login', payload: { email: a.ownerEmail, password } })
    expect(response.statusCode).toBe(403)
    const other = await server.inject({ method: 'POST', url: '/api/admin/auth/login', headers: { origin: 'https://outro-site.example.com' }, payload: { email: a.ownerEmail, password } })
    expect(other.statusCode).toBe(403)
  })

  it('bloqueia o e-mail depois de tentativas erradas, mesmo com a senha certa', async () => {
    for (let i = 0; i < 3; i++) expect((await login('limite@empresa-a.example.com', 'senha-errada-123')).statusCode).toBe(401)
    expect((await login('limite@empresa-a.example.com')).statusCode).toBe(429)
  })

  it('mantém o e-mail único em toda a plataforma', async () => {
    await expect(createCompany(owner, config.db, {
      companyName: 'Outra', storeName: 'Outra', slug: 'outra', ownerName: 'Outra', ownerEmail: a.ownerEmail, ownerPassword: password,
    })).rejects.toThrow('já pertence')
  })
})

describe('sessão', () => {
  it('cada empresa vê apenas a própria loja', async () => {
    const storeA = await get('/api/admin/loja', await sessionCookie(a.ownerEmail))
    const storeB = await get('/api/admin/loja', await sessionCookie(b.ownerEmail))
    expect(storeA.json()).toMatchObject({ id: a.storeId, slug: 'empresa-a' })
    expect(storeB.json()).toMatchObject({ id: b.storeId, slug: 'empresa-b' })
  })

  it('recusa cookie ausente ou forjado', async () => {
    expect((await get('/api/admin/auth/me')).statusCode).toBe(401)
    expect((await get('/api/admin/auth/me', 'lojax_sessao=' + 'x'.repeat(43))).statusCode).toBe(401)
  })

  it('encerra a sessão no logout', async () => {
    const cookie = await sessionCookie(a.ownerEmail)
    const logout = await server.inject({ method: 'POST', url: '/api/admin/auth/logout', headers: { ...origin, cookie } })
    expect(logout.statusCode).toBe(204)
    expect((await get('/api/admin/auth/me', cookie)).statusCode).toBe(401)
  })

  it('desativar o usuário encerra o acesso na requisição seguinte', async () => {
    const cookie = await sessionCookie('admin@empresa-a.example.com')
    expect((await get('/api/admin/auth/me', cookie)).statusCode).toBe(200)
    await asOwner(owner, a.companyId, `UPDATE lojax.users SET status = 'inativo' WHERE email = 'admin@empresa-a.example.com'`)
    expect((await get('/api/admin/auth/me', cookie)).statusCode).toBe(401)
  })
})

describe('permissões', () => {
  it('aplica o perfil do usuário em cada rota', async () => {
    const cookie = await sessionCookie('atendimento@empresa-a.example.com')
    const me = await get('/api/admin/auth/me', cookie)
    expect(me.json().user.permissions).toMatchObject({ configuracoes: 'nenhum', clientes: 'ver' })
    expect((await get('/api/admin/loja', cookie)).statusCode).toBe(403)
  })
})
