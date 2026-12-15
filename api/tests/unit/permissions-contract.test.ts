// As permissões do servidor precisam ser as mesmas que o painel exibe (src/access-store.ts do front).
import { describe, expect, it } from 'vitest'
import { accessLevels, accessModules, effectivePermissions, rolePermissions } from '../../src/auth/permissions.ts'

// Caminho montado em tempo de execução para o typecheck da API não incluir o código do front.
const frontModule = ['..', '..', '..', 'src', 'access-store.ts'].join('/')

describe('contrato de permissões com o front', async () => {
  const front = await import(/* @vite-ignore */ new URL(frontModule, import.meta.url).href)

  it('usa as mesmas áreas e níveis', () => {
    expect([...accessModules].sort()).toEqual(Object.keys(front.accessModules).sort())
    expect([...accessLevels].sort()).toEqual(Object.keys(front.accessLevels).sort())
  })

  it('usa as mesmas permissões em cada perfil fixo', () => {
    for (const [role, permissions] of Object.entries(rolePermissions)) {
      expect(permissions, role).toEqual(front.accessRoles[role].permissions)
    }
  })

  it('perfil personalizado parte de "nenhum" e ignora valores desconhecidos', () => {
    const permissions = effectivePermissions('personalizado', { produtos: 'editar', inexistente: 'editar', pedidos: 'tudo' })
    expect(permissions.produtos).toBe('editar')
    expect(permissions.pedidos).toBe('nenhum')
    expect(permissions.usuarios).toBe('nenhum')
  })
})
