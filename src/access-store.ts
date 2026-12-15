// Usuários, perfis de acesso e sessão do painel.
// Demonstração local: não há senha verificada nem token. No backend, autenticação, sessão e permissões
// devem ser validadas no servidor em toda requisição; o front apenas esconde o que o perfil não pode usar.

export const accessModules = {
  'visao-geral': { label: 'Visão geral', description: 'Indicadores e resumos da loja.' },
  produtos: { label: 'Produtos', description: 'Catálogo, categorias, marcas, características e variações.' },
  estoque: { label: 'Estoque', description: 'Lançamentos de entrada, saída e balanço, custos e notas fiscais.' },
  pedidos: { label: 'Pedidos', description: 'Consulta e andamento dos pedidos.' },
  expedicao: { label: 'Expedição', description: 'Separação, embalagem, etiquetas, postagem e rastreamento.' },
  fiscal: { label: 'Notas fiscais', description: 'Geração, emissão e cancelamento de NF-e de saída.' },
  financeiro: { label: 'Rentabilidade', description: 'Custos, taxas e margem de contribuição de pedidos e produtos.' },
  clientes: { label: 'Clientes', description: 'Clientes e carrinhos abandonados.' },
  avaliacoes: { label: 'Avaliações', description: 'Moderação das avaliações de produtos.' },
  promocoes: { label: 'Promoções', description: 'Cupons e descontos progressivos.' },
  marketing: { label: 'Marketing', description: 'SEO (metatags, sitemap, robots) e relatórios de visitas, buscas e descontos.' },
  configuracoes: { label: 'Configurações', description: 'Loja, domínios, pagamentos, frete, temas e páginas.' },
  usuarios: { label: 'Usuários e permissões', description: 'Convites, perfis e acesso ao painel.' },
} as const

export type AccessModule = keyof typeof accessModules
export const accessLevels = { nenhum: 'Sem acesso', ver: 'Consultar', editar: 'Consultar e alterar' } as const
export type AccessLevel = keyof typeof accessLevels
export type Permissions = Record<AccessModule, AccessLevel>

const all = (level: AccessLevel) => Object.fromEntries(Object.keys(accessModules).map((key) => [key, level])) as Permissions

export const accessRoles = {
  proprietario: { label: 'Proprietário', description: 'Acesso total. Não pode ser desativado nem ter o perfil alterado.', permissions: all('editar') },
  administrador: { label: 'Administrador', description: 'Acesso total, inclusive usuários.', permissions: all('editar') },
  estoque: {
    label: 'Estoque e expedição', description: 'Lança estoque, acompanha pedidos e emite notas fiscais.',
    permissions: { ...all('nenhum'), 'visao-geral': 'ver', produtos: 'ver', estoque: 'editar', pedidos: 'editar', expedicao: 'editar', fiscal: 'editar' },
  },
  atendimento: {
    label: 'Atendimento', description: 'Consulta pedidos, entregas e clientes e modera avaliações.',
    permissions: { ...all('nenhum'), 'visao-geral': 'ver', produtos: 'ver', pedidos: 'ver', expedicao: 'ver', fiscal: 'ver', clientes: 'ver', avaliacoes: 'editar' },
  },
  personalizado: { label: 'Personalizado', description: 'Permissões escolhidas área por área.', permissions: all('nenhum') },
} as const satisfies Record<string, { label: string; description: string; permissions: Permissions }>

export type AccessRole = keyof typeof accessRoles

export const userStatuses = {
  ativo: { label: 'Ativo', tone: 'green' },
  convidado: { label: 'Convite pendente', tone: 'amber' },
  inativo: { label: 'Inativo', tone: 'neutral' },
} as const
export type UserStatus = keyof typeof userStatuses

export interface PanelUser {
  id: string
  name: string
  email: string
  role: AccessRole
  /** Usado apenas no perfil personalizado. */
  permissions?: Permissions
  status: UserStatus
  lastAccess?: string
  createdAt: string
}

export const permissionsOf = (user: PanelUser): Permissions =>
  user.role === 'personalizado' ? { ...all('nenhum'), ...user.permissions } : accessRoles[user.role].permissions

const rank: Record<AccessLevel, number> = { nenhum: 0, ver: 1, editar: 2 }
export const allows = (user: PanelUser | undefined, module: AccessModule, level: Exclude<AccessLevel, 'nenhum'> = 'ver') =>
  Boolean(user && user.status === 'ativo' && rank[permissionsOf(user)[module]] >= rank[level])

/** Área do painel correspondente ao endereço. A ordem importa: rotas mais específicas primeiro. */
export function moduleForPath(pathname: string): AccessModule | undefined {
  const rules: [RegExp, AccessModule][] = [
    [/^\/configuracoes\/usuarios(?:\/|$)/, 'usuarios'],
    [/^\/configuracoes\/custos(?:\/|$)/, 'financeiro'],
    [/^\/rentabilidade(?:\/|$)/, 'financeiro'],
    [/^\/produtos\/estoque(?:\/|$)/, 'estoque'],
    [/^\/(produtos)(?:\/|$)/, 'produtos'],
    [/^\/avaliacoes(?:\/|$)/, 'avaliacoes'],
    [/^\/visao-geral(?:\/|$)/, 'visao-geral'],
    [/^\/pedidos(?:\/|$)/, 'pedidos'],
    [/^\/expedicao(?:\/|$)/, 'expedicao'],
    [/^\/notas-fiscais(?:\/|$)/, 'fiscal'],
    [/^\/(clientes|carrinhos-abandonados)(?:\/|$)/, 'clientes'],
    [/^\/(promocoes|cupons)(?:\/|$)/, 'promocoes'],
    [/^\/marketing(?:\/|$)/, 'marketing'],
    [/^\/configuracoes(?:\/|$)/, 'configuracoes'],
  ]
  return rules.find(([pattern]) => pattern.test(pathname))?.[1]
}

/** Primeira área que o usuário pode consultar, para redirecionar após o login. */
export const homePath: Record<AccessModule, string> = {
  'visao-geral': '/visao-geral', produtos: '/produtos', estoque: '/produtos/estoque', pedidos: '/pedidos', expedicao: '/expedicao', fiscal: '/notas-fiscais', financeiro: '/rentabilidade', clientes: '/clientes',
  avaliacoes: '/avaliacoes', promocoes: '/promocoes', marketing: '/marketing', configuracoes: '/configuracoes', usuarios: '/configuracoes/usuarios',
}
export const firstAllowedPath = (user: PanelUser) =>
  homePath[(Object.keys(accessModules) as AccessModule[]).find((module) => allows(user, module)) ?? 'visao-geral']

const sampleUsers: PanelUser[] = [
  { id: 'u-proprietario', name: 'Conta principal', email: 'dono@example.com', role: 'proprietario', status: 'ativo', createdAt: '2026-10-01T09:00:00-03:00', lastAccess: '2026-12-02T18:20:00-03:00' },
  { id: 'u-estoque', name: 'Carlos Souza', email: 'estoque@example.com', role: 'estoque', status: 'ativo', createdAt: '2026-11-03T10:00:00-03:00', lastAccess: '2026-12-02T09:05:00-03:00' },
  { id: 'u-atendimento', name: 'Júlia Prado', email: 'atendimento@example.com', role: 'atendimento', status: 'ativo', createdAt: '2026-11-10T14:00:00-03:00' },
  { id: 'u-convite', name: 'Marcos Lima', email: 'marcos@example.com', role: 'administrador', status: 'convidado', createdAt: '2026-12-01T11:30:00-03:00' },
]

const usersKey = 'rarissimo-shop:users:v1'
const sessionKey = 'rarissimo-shop:session:v1'
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function isPermissions(value: unknown): value is Partial<Permissions> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && Object.entries(value).every(([key, level]) => Object.hasOwn(accessModules, key) && typeof level === 'string' && Object.hasOwn(accessLevels, level))
}

function isUser(value: unknown): value is PanelUser {
  if (typeof value !== 'object' || value === null) return false
  const user = value as Partial<PanelUser>
  return [user.id, user.name, user.email, user.createdAt].every((field) => typeof field === 'string')
    && typeof user.role === 'string' && Object.hasOwn(accessRoles, user.role)
    && typeof user.status === 'string' && Object.hasOwn(userStatuses, user.status)
    && (user.permissions === undefined || isPermissions(user.permissions))
    && (user.lastAccess === undefined || typeof user.lastAccess === 'string')
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase()

// Adaptador local. A API deverá expor sessão, usuários da loja, convite por e-mail e recuperação de senha.
export const accessStore = {
  usersKey, sessionKey,
  readUsers(): PanelUser[] {
    const raw = localStorage.getItem(usersKey)
    if (raw === null) return sampleUsers
    const stored: unknown = JSON.parse(raw)
    if (!Array.isArray(stored) || !stored.every(isUser)) throw new Error('Os usuários locais estão indisponíveis.')
    return stored
  },
  readSession(): string | undefined {
    const raw = localStorage.getItem(sessionKey)
    if (raw === null) return undefined
    const session: unknown = JSON.parse(raw)
    return typeof session === 'object' && session !== null && typeof (session as { userId?: unknown }).userId === 'string'
      ? (session as { userId: string }).userId : undefined
  },
  /** Login de demonstração: aceita qualquer senha não vazia de um usuário ativo. A senha não é guardada. */
  login(email: string, password: string): PanelUser {
    if (!emailPattern.test(email.trim()) || !password) throw new Error('Informe e-mail e senha.')
    const users = accessStore.readUsers()
    const user = users.find((item) => item.email === normalizeEmail(email))
    if (!user || user.status === 'inativo') throw new Error('E-mail ou senha incorretos, ou acesso desativado.')
    if (user.status === 'convidado') throw new Error('Este convite ainda não foi aceito. Use o link enviado por e-mail para criar a senha.')
    const updated = { ...user, lastAccess: new Date().toISOString() }
    localStorage.setItem(usersKey, JSON.stringify(users.map((item) => item.id === user.id ? updated : item)))
    localStorage.setItem(sessionKey, JSON.stringify({ userId: user.id, startedAt: updated.lastAccess }))
    return updated
  },
  logout() {
    localStorage.removeItem(sessionKey)
  },
  /** Cria (convite) ou edita um usuário, aplicando as regras que protegem o acesso à conta. */
  saveUser(actor: PanelUser, draft: Omit<PanelUser, 'createdAt' | 'lastAccess'>, isNew: boolean): PanelUser[] {
    if (!allows(actor, 'usuarios', 'editar')) throw new Error('Seu perfil não permite alterar usuários.')
    const users = accessStore.readUsers()
    const existing = users.find((item) => item.id === draft.id)
    if (!isNew && !existing) throw new Error('O usuário não está mais disponível.')
    const name = draft.name.trim()
    const email = normalizeEmail(draft.email)
    if (!name) throw new Error('Informe o nome do usuário.')
    if (!emailPattern.test(email)) throw new Error('Informe um e-mail válido.')
    if (users.some((item) => item.id !== draft.id && item.email === email)) throw new Error('Já existe um usuário com esse e-mail.')
    if (draft.role === 'proprietario' && existing?.role !== 'proprietario') throw new Error('O perfil Proprietário não pode ser atribuído. A transferência de propriedade depende do backend.')
    if (existing?.role === 'proprietario' && (draft.role !== 'proprietario' || draft.status !== 'ativo')) throw new Error('O proprietário não pode ter o perfil alterado nem ser desativado.')
    if (existing && existing.id === actor.id && (draft.role !== existing.role || draft.status !== existing.status)) {
      throw new Error('Você não pode alterar o próprio perfil ou situação. Peça a outro administrador.')
    }
    if (draft.role === 'personalizado' && !Object.values({ ...all('nenhum'), ...draft.permissions }).some((level) => level !== 'nenhum')) {
      throw new Error('Libere ao menos uma área para o perfil personalizado.')
    }
    if (existing && draft.status === 'convidado' && existing.status !== 'convidado') throw new Error('Um usuário que já acessou não volta a ter convite pendente.')
    const user: PanelUser = {
      id: draft.id, name, email, role: draft.role, status: isNew ? 'convidado' : draft.status,
      ...(draft.role === 'personalizado' && { permissions: { ...all('nenhum'), ...draft.permissions } }),
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      ...(existing?.lastAccess && { lastAccess: existing.lastAccess }),
    }
    const next = isNew ? [...users, user] : users.map((item) => item.id === user.id ? user : item)
    localStorage.setItem(usersKey, JSON.stringify(next))
    return next
  },
}
