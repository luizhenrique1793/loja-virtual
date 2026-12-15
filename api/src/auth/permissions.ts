import { z } from 'zod'

// Mesmas áreas, níveis e perfis de src/access-store.ts (o teste tests/unit/permissions-contract.test.ts
// compara os dois). No servidor, a permissão é verificada em toda rota; o front apenas esconde telas.

export const accessModules = [
  'visao-geral', 'produtos', 'estoque', 'pedidos', 'expedicao', 'fiscal', 'financeiro',
  'clientes', 'avaliacoes', 'promocoes', 'marketing', 'configuracoes', 'usuarios',
] as const
export type AccessModule = (typeof accessModules)[number]

export const accessLevels = ['nenhum', 'ver', 'editar'] as const
export type AccessLevel = (typeof accessLevels)[number]
export type Permissions = Record<AccessModule, AccessLevel>

export const roles = ['proprietario', 'administrador', 'estoque', 'atendimento', 'personalizado'] as const
export type Role = (typeof roles)[number]

const all = (level: AccessLevel) => Object.fromEntries(accessModules.map((module) => [module, level])) as Permissions

export const rolePermissions: Record<Exclude<Role, 'personalizado'>, Permissions> = {
  proprietario: all('editar'),
  administrador: all('editar'),
  estoque: { ...all('nenhum'), 'visao-geral': 'ver', produtos: 'ver', estoque: 'editar', pedidos: 'editar', expedicao: 'editar', fiscal: 'editar' },
  atendimento: { ...all('nenhum'), 'visao-geral': 'ver', produtos: 'ver', pedidos: 'ver', expedicao: 'ver', fiscal: 'ver', clientes: 'ver', avaliacoes: 'editar' },
}

const moduleName = z.enum(accessModules)
const levelName = z.enum(accessLevels)

/** Permissões efetivas. Áreas ou níveis desconhecidos no perfil personalizado contam como "nenhum". */
export function effectivePermissions(role: string, stored: unknown): Permissions {
  if (role === 'personalizado') {
    const permissions = all('nenhum')
    if (typeof stored === 'object' && stored !== null && !Array.isArray(stored)) {
      for (const [key, value] of Object.entries(stored)) {
        const module = moduleName.safeParse(key)
        const level = levelName.safeParse(value)
        if (module.success && level.success) permissions[module.data] = level.data
      }
    }
    return permissions
  }
  return (roles as readonly string[]).includes(role) ? rolePermissions[role as Exclude<Role, 'personalizado'>] : all('nenhum')
}

const rank: Record<AccessLevel, number> = { nenhum: 0, ver: 1, editar: 2 }
export const allows = (permissions: Permissions, module: AccessModule, level: Exclude<AccessLevel, 'nenhum'>) =>
  rank[permissions[module]] >= rank[level]
