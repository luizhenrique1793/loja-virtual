import { Lock } from 'lucide-react'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { accessStore, allows, firstAllowedPath, moduleForPath, type AccessLevel, type AccessModule, type PanelUser } from './access-store'
import { EmptyState } from './ui'

function readState() {
  try {
    const users = accessStore.readUsers()
    const userId = accessStore.readSession()
    const user = users.find((item) => item.id === userId && item.status === 'ativo')
    return { users, user, unavailable: false }
  } catch {
    return { users: [] as PanelUser[], user: undefined, unavailable: true }
  }
}

const AccessContext = createContext<ReturnType<typeof readState> & {
  login: (email: string, password: string) => PanelUser
  logout: () => void
  saveUser: (draft: Omit<PanelUser, 'createdAt' | 'lastAccess'>, isNew: boolean) => void
  can: (module: AccessModule, level?: Exclude<AccessLevel, 'nenhum'>) => boolean
} | null>(null)

export function AccessProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(readState)
  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key === null || event.key === accessStore.usersKey || event.key === accessStore.sessionKey) setState(readState())
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  return <AccessContext.Provider value={{
    ...state,
    login(email, password) {
      const user = accessStore.login(email, password)
      setState(readState())
      return user
    },
    logout() {
      accessStore.logout()
      setState(readState())
    },
    saveUser(draft, isNew) {
      if (!state.user) throw new Error('Sessão encerrada. Entre novamente.')
      accessStore.saveUser(state.user, draft, isNew)
      setState(readState())
    },
    can: (module, level = 'ver') => allows(state.user, module, level),
  }}>{children}</AccessContext.Provider>
}

export function useAccess() {
  const context = useContext(AccessContext)
  if (!context) throw new Error('Controle de acesso indisponível.')
  return context
}

/** Protege o painel: sem sessão, leva ao login; sem permissão na área, mostra o aviso. */
export function RequireAccess({ children }: { children: ReactNode }) {
  const { user } = useAccess()
  const location = useLocation()
  if (!user) return <Navigate to={`/entrar?r=${encodeURIComponent(location.pathname + location.search)}`} replace />
  const module = moduleForPath(location.pathname)
  if (module && !allows(user, module)) return <NoAccess home={firstAllowedPath(user)} />
  // Áreas de formulários sem bloqueio próprio por ação ficam inteiramente somente leitura.
  if (module && (module === 'promocoes' || module === 'configuracoes') && !allows(user, module, 'editar')) {
    return <><ReadOnlyNotice module={module} /><fieldset className="form-scope" disabled>{children}</fieldset></>
  }
  return children
}

function NoAccess({ home }: { home: string }) {
  return <section className="panel"><EmptyState title="Sem permissão para esta área"
    description="Seu perfil de acesso não inclui esta parte do painel. Peça a um administrador para revisar suas permissões."
    action={<Link className="button button-primary" to={home}>Ir para o início</Link>} /></section>
}

/** Aviso exibido em telas que o perfil pode consultar, mas não alterar. */
export function ReadOnlyNotice({ module }: { module: AccessModule }) {
  const { can } = useAccess()
  if (can(module, 'editar')) return null
  return <div className="notice notice-info" role="status"><Lock size={18} aria-hidden="true" />Seu perfil permite apenas consultar esta área.</div>
}
