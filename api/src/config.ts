import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

const envFile = fileURLToPath(new URL('../.env', import.meta.url))
if (existsSync(envFile)) process.loadEnvFile(envFile)

const databaseName = z.string().regex(/^[a-z_][a-z0-9_]{0,40}$/, 'use letras minúsculas, números e _')
const optionalSecret = z.string().optional().transform((value) => value || undefined)

const schema = z.object({
  PANEL_ORIGIN: z.url().transform((value) => new URL(value).origin),
  STORE_BASE_DOMAIN: z.string().min(1).transform((value) => value.trim().toLowerCase().replace(/\.$/, '')),
  STORE_URL_SCHEME: z.enum(['http', 'https']).default('https'),
  STORE_URL_PORT: z.coerce.number().int().min(1).max(65535).optional(),

  API_HOST: z.string().default('127.0.0.1'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3333),
  TRUST_PROXY: z.string().default('false'),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(12),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  DB_HOST: z.string().default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(15432),
  DB_SSL: z.enum(['disable', 'require']).default('disable'),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),

  DB_NAME: databaseName.default('lojax_dev'),
  DB_OWNER_PASSWORD: optionalSecret,
  DB_APP_PASSWORD: optionalSecret,

  TEST_DB_NAME: databaseName.default('lojax_test'),
  TEST_DB_OWNER_PASSWORD: optionalSecret,
  TEST_DB_APP_PASSWORD: optionalSecret,
})

export type Target = 'dev' | 'test'

export interface DatabaseTarget {
  /** Marcador gravado no banco pelo 02-preparar-banco.sql. Nada roda em banco sem o marcador esperado. */
  marker: 'lojax:desenvolvimento' | 'lojax:testes-descartavel'
  host: string
  port: number
  ssl: boolean
  database: string
  ownerRole: string
  appRole: string
  authRole: string
  ownerPassword?: string
  appPassword?: string
  poolMax: number
}

export interface Config {
  panelOrigin: string
  secureCookies: boolean
  store: { baseDomain: string; scheme: 'http' | 'https'; port?: number }
  api: { host: string; port: number; trustProxy: boolean | string; logLevel: string }
  sessionTtlHours: number
  db: DatabaseTarget
}

export function loadConfig(target: Target = 'dev', env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env)
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('\n  ')
    throw new Error(`Configuração inválida em api/.env:\n  ${problems}`)
  }
  const e = parsed.data
  if (e.DB_NAME === e.TEST_DB_NAME) throw new Error('DB_NAME e TEST_DB_NAME precisam ser bancos diferentes.')

  const database = target === 'test' ? e.TEST_DB_NAME : e.DB_NAME
  const trustProxy = e.TRUST_PROXY === 'false' ? false : e.TRUST_PROXY === 'true' ? true : e.TRUST_PROXY

  return {
    panelOrigin: e.PANEL_ORIGIN,
    secureCookies: e.PANEL_ORIGIN.startsWith('https://'),
    store: { baseDomain: e.STORE_BASE_DOMAIN, scheme: e.STORE_URL_SCHEME, port: e.STORE_URL_PORT },
    api: { host: e.API_HOST, port: e.API_PORT, trustProxy, logLevel: e.LOG_LEVEL },
    sessionTtlHours: e.SESSION_TTL_HOURS,
    db: {
      marker: target === 'test' ? 'lojax:testes-descartavel' : 'lojax:desenvolvimento',
      host: e.DB_HOST,
      port: e.DB_PORT,
      ssl: e.DB_SSL === 'require',
      database,
      ownerRole: `${database}_owner`,
      appRole: `${database}_app`,
      authRole: `${database}_auth`,
      ownerPassword: target === 'test' ? e.TEST_DB_OWNER_PASSWORD : e.DB_OWNER_PASSWORD,
      appPassword: target === 'test' ? e.TEST_DB_APP_PASSWORD : e.DB_APP_PASSWORD,
      poolMax: e.DB_POOL_MAX,
    },
  }
}

/** Endereço público da loja, montado a partir da configuração. Nunca é gravado no banco. */
export function storeUrl(config: Config, slug: string) {
  const port = config.store.port ? `:${config.store.port}` : ''
  return `${config.store.scheme}://${slug}.${config.store.baseDomain}${port}`
}
