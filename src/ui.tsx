import { Box, CheckCircle2, CircleDollarSign, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, FlaskConical, LayoutDashboard, LogOut, Megaphone, Menu, Receipt, PackageOpen, Search, Settings, ShoppingBag, ShoppingCart, Store, Tag, Truck, UsersRound, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { RequireAccess, useAccess } from './access'
import { accessRoles, type AccessModule } from './access-store'

const sections: { label: string; to: string; icon: typeof Box; modules: AccessModule[] }[] = [
  { label: 'Visão geral', to: '/visao-geral', icon: LayoutDashboard, modules: ['visao-geral'] },
  { label: 'Produtos', to: '/produtos', icon: Box, modules: ['produtos', 'estoque', 'avaliacoes'] },
  { label: 'Pedidos', to: '/pedidos', icon: ShoppingBag, modules: ['pedidos'] },
  { label: 'Expedição', to: '/expedicao', icon: Truck, modules: ['expedicao'] },
  { label: 'Notas fiscais', to: '/notas-fiscais', icon: Receipt, modules: ['fiscal'] },
  { label: 'Rentabilidade', to: '/rentabilidade', icon: CircleDollarSign, modules: ['financeiro'] },
  { label: 'Clientes', to: '/clientes', icon: UsersRound, modules: ['clientes'] },
  { label: 'Carrinhos abandonados', to: '/carrinhos-abandonados', icon: ShoppingCart, modules: ['clientes'] },
  { label: 'Promoções', to: '/promocoes', icon: Tag, modules: ['promocoes'] },
  { label: 'Marketing', to: '/marketing', icon: Megaphone, modules: ['marketing'] },
  { label: 'Configurações', to: '/configuracoes', icon: Settings, modules: ['configuracoes', 'usuarios'] },
]

export function Layout() {
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  const drawer = useRef<HTMLDialogElement>(null)
  const closeDrawerButton = useRef<HTMLButtonElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const section = sections.find(({ to }) => pathname === to || pathname.startsWith(to + '/')
    || (to === '/produtos' && /^\/avaliacoes(?:\/|$)/.test(pathname))
    || (to === '/promocoes' && /^\/cupons(?:\/|$)/.test(pathname)))

  useEffect(() => {
    document.title = `${section?.label ?? 'Administração'} | Raríssimo Shop`
    drawer.current?.close()
    window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [pathname, section])

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1024px)')
    const closeOnDesktop = () => {
      if (desktop.matches) drawer.current?.close()
    }
    desktop.addEventListener('change', closeOnDesktop)
    return () => desktop.removeEventListener('change', closeOnDesktop)
  }, [])

  function openMenu() {
    if (drawer.current && !drawer.current.open) {
      drawer.current.showModal()
      closeDrawerButton.current?.focus({ preventScroll: true })
      setMenuOpen(true)
    }
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#conteudo">Ir para o conteúdo</a>
      <header className="mobile-header">
        <button type="button" className="sidebar-button" aria-label="Abrir menu de navegação" aria-haspopup="dialog"
          aria-controls="menu-do-painel" aria-expanded={menuOpen} onClick={openMenu}><Menu size={21} aria-hidden="true" /></button>
        <Brand compact />
        <span className="mobile-demo">Dados de demonstração</span>
      </header>
      <aside className="sidebar">
        <div className="sidebar-heading"><Brand /></div>
        <Navigation />
        <SidebarFooter />
      </aside>
      <dialog className="nav-drawer" id="menu-do-painel" ref={drawer} aria-label="Menu do painel"
        onClose={() => setMenuOpen(false)} onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            drawer.current?.close()
          }
        }} onClick={(event) => {
          if (event.target === event.currentTarget) drawer.current?.close()
        }}>
        <div className="drawer-content">
          <div className="sidebar-heading">
            <Brand onClick={() => drawer.current?.close()} />
            <button type="button" className="sidebar-button" aria-label="Fechar menu" ref={closeDrawerButton}
              onClick={() => drawer.current?.close()}><X size={20} aria-hidden="true" /></button>
          </div>
          <Navigation onNavigate={() => drawer.current?.close()} />
          <SidebarFooter />
        </div>
      </dialog>
      <div className="workspace">
        <main id="conteudo" ref={main} tabIndex={-1} className="content">
          <div className="topbar">
            <div className="breadcrumb"><span>Loja virtual</span>{section && <><span aria-hidden="true">/</span><strong>{section.label}</strong></>}</div>
            <span className="demo-label"><FlaskConical size={15} aria-hidden="true" /> Dados de demonstração</span>
          </div>
          <RequireAccess><Outlet /></RequireAccess>
        </main>
      </div>
    </div>
  )
}

function Brand({ compact = false, onClick }: { compact?: boolean; onClick?: () => void }) {
  return <Link to="/visao-geral" className={compact ? 'brand brand-compact' : 'brand'} aria-label="Raríssimo Shop, início" onClick={onClick}>
    <span className="brand-mark"><Store size={compact ? 16 : 19} aria-hidden="true" /></span>
    <span><strong>Raríssimo Shop</strong>{!compact && <small>Painel administrativo</small>}</span>
  </Link>
}

function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  const { pathname } = useLocation()
  const { can } = useAccess()
  // Cada seção leva à primeira subárea liberada para o perfil.
  const entry = (to: string) => to === '/produtos' && !can('produtos') ? (can('estoque') ? '/produtos/estoque' : '/avaliacoes')
    : to === '/configuracoes' && !can('configuracoes') ? '/configuracoes/usuarios' : to
  const inCoupons = /^\/cupons(?:\/|$)/.test(pathname)
  const inPromotions = inCoupons || /^\/promocoes(?:\/|$)/.test(pathname)
  const inProducts = /^\/(produtos|avaliacoes)(?:\/|$)/.test(pathname)
  return <nav aria-label="Navegação principal" className="sidebar-nav">
    <span className="nav-label">Gestão da loja</span>
    {sections.filter(({ modules }) => modules.some((module) => can(module))).map(({ label, to: path, icon: Icon }) => { const to = entry(path); return (
      path === '/produtos' ? <div key={path}>
        <NavLink to={to} className={inProducts ? 'active' : undefined} onClick={onNavigate}><Icon size={18} aria-hidden="true" />{label}</NavLink>
        {inProducts && <div className="sidebar-subnav" role="group" aria-label="Produtos">
          {can('produtos') && <NavLink to="/produtos" end onClick={onNavigate}>Catálogo</NavLink>}
          {can('estoque') && <NavLink to="/produtos/estoque" onClick={onNavigate}>Estoque</NavLink>}
          {can('produtos') && <>
            <NavLink to="/produtos/categorias" onClick={onNavigate}>Categorias</NavLink>
            <NavLink to="/produtos/marcas" onClick={onNavigate}>Marcas</NavLink>
            <NavLink to="/produtos/caracteristicas" onClick={onNavigate}>Características</NavLink>
          </>}
          {can('avaliacoes') && <NavLink to="/avaliacoes" onClick={onNavigate}>Avaliações</NavLink>}
        </div>}
      </div> : path === '/promocoes' ? <div key={path}>
        <NavLink end to={to} className={inPromotions ? 'active' : undefined} onClick={onNavigate}><Icon size={18} aria-hidden="true" />{label}</NavLink>
        {inPromotions && <div className="sidebar-subnav" role="group" aria-label="Promoções">
          <NavLink to="/cupons" onClick={onNavigate}>Cupons</NavLink>
          <NavLink to="/promocoes/progressivos" onClick={onNavigate}>Descontos progressivos</NavLink>
        </div>}
      </div> : <NavLink to={to} key={path} onClick={onNavigate}><Icon size={18} aria-hidden="true" />{label}</NavLink>
    )})}
  </nav>
}

function SidebarFooter() {
  const { user, logout } = useAccess()
  const navigate = useNavigate()
  return <div className="sidebar-footer">
    {user && <div className="sidebar-user">
      <span className="sidebar-avatar" aria-hidden="true">{user.name.trim().charAt(0).toUpperCase()}</span>
      <span><strong>{user.name}</strong><small>{accessRoles[user.role].label}</small></span>
      <button type="button" className="sidebar-logout" onClick={() => { logout(); navigate('/entrar?saiu=1', { replace: true }) }}>
        <LogOut size={16} aria-hidden="true" /> Sair</button>
    </div>}
    <span className="sidebar-env"><FlaskConical size={16} aria-hidden="true" /> Ambiente local</span>
  </div>
}

export function PageHeading({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="page-heading">
      <div><h1>{title}</h1>{description && <p>{description}</p>}</div>
      {action}
    </div>
  )
}

export type Tone = 'purple' | 'green' | 'blue' | 'amber' | 'red' | 'neutral'

export function PanelHeading({ title, id, icon, action }: { title: string; id?: string; icon?: ReactNode; action?: ReactNode }) {
  return <div className={action ? 'panel-heading panel-heading-with-action' : 'panel-heading'}>
    <div className="panel-title">
      {icon && <span className="section-icon tone-purple" aria-hidden="true">{icon}</span>}
      <h2 id={id}>{title}</h2>
    </div>
    {action}
  </div>
}

export function Stat({ icon, tone = 'purple', label, value, to }: {
  icon?: ReactNode; tone?: Tone; label: string; value: string | number; to?: string
}) {
  const content = <>
    <div className="stat-label"><span>{label}</span>{icon && <span className={`stat-icon tone-${tone}`} aria-hidden="true">{icon}</span>}</div>
    <strong className="stat-value">{value}</strong>
  </>
  return to ? <Link className="stat-card stat-link" to={to}>{content}</Link> : <div className="stat-card">{content}</div>
}

export function Notice({ tone = 'success', children, role }: { tone?: 'success' | 'error' | 'info'; children: ReactNode; role?: 'alert' | 'status' }) {
  const Icon = tone === 'success' ? CheckCircle2 : CircleAlert
  return <div className={`notice notice-${tone}`} role={role ?? (tone === 'error' ? 'alert' : 'status')}>
    <Icon size={18} aria-hidden="true" />{children}
  </div>
}

export function SearchField({ label, caption, value, onChange }: {
  label: string; caption?: string; value: string; onChange: (value: string) => void
}) {
  const id = useId()
  return (
    <div className="search-control">
      {caption && <label className="control-label" htmlFor={id}>{caption}</label>}
      <div className="search-field">
        <Search size={18} aria-hidden="true" />
        <input id={id} type="search" aria-label={label} placeholder={label} value={value} onChange={(event) => onChange(event.target.value)} />
        {value && <button className="icon-button" type="button" aria-label="Limpar busca" onClick={() => onChange('')}><X size={16} aria-hidden="true" /></button>}
      </div>
    </div>
  )
}

export function FilterField({ label, value, onChange, children }: {
  label: string; value: string; onChange: (value: string) => void; children: ReactNode
}) {
  return (
    <label className="filter-field">
      <span>{label}</span>
      <span className="select-wrap">
        <select value={value} onChange={(event) => onChange(event.target.value)}>{children}</select>
        <ChevronDown size={15} aria-hidden="true" />
      </span>
    </label>
  )
}

function parseDateField(text: string) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text)
  if (!match || match[3] === '0000') return null
  const iso = `${match[3]}-${match[2]}-${match[1]}`
  const date = new Date(`${iso}T12:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null
}

export function DateField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = useId()
  const [draft, setDraft] = useState<{ source: string; text: string }>()
  const [touched, setTouched] = useState(false)
  const text = draft?.source === value ? draft.text : value.split('-').reverse().join('/')
  const invalid = Boolean(touched && text && !parseDateField(text))

  function update(raw: string) {
    const digits = raw.replace(/\D/g, '').slice(0, 8)
    const masked = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/')
    const canonical = masked ? parseDateField(masked) : ''
    setDraft({ source: canonical ?? value, text: masked })
    setTouched(false)
    if (canonical !== null && canonical !== value) onChange(canonical)
  }

  return <div className="field date-filter">
    <label htmlFor={id}>{label}</label>
    <input id={id} className="metric" inputMode="numeric" placeholder="DD/MM/AAAA" value={text}
      aria-invalid={invalid || undefined} aria-describedby={invalid ? `${id}-erro` : undefined}
      onChange={(event) => update(event.target.value)} onBlur={() => setTouched(true)} />
    {invalid && <span id={`${id}-erro`} className="field-hint">Informe uma data válida.</span>}
  </div>
}

export const pageSize = 6

export function listPage(value: string | null, count: number) {
  const last = Math.max(1, Math.ceil(count / pageSize))
  const requested = Number(value)
  return Number.isInteger(requested) ? Math.max(1, Math.min(requested, last)) : 1
}

export function ListFooter({ count, page, label, onPage }: { count: number; page: number; label: string; onPage: (page: number) => void }) {
  const last = Math.max(1, Math.ceil(count / pageSize))
  return (
    <div className="list-footer">
      <span role="status">{count > 0 ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, count)} de ${count} ${label}` : '0 resultados'}</span>
      {last > 1 && <nav aria-label="Paginação" className="pagination">
        <button className="icon-button" type="button" aria-label="Página anterior" disabled={page === 1} onClick={() => onPage(page - 1)}><ChevronLeft size={17} /></button>
        <span aria-current="page">{page} / {last}</span>
        <button className="icon-button" type="button" aria-label="Próxima página" disabled={page === last} onClick={() => onPage(page + 1)}><ChevronRight size={17} /></button>
      </nav>}
    </div>
  )
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <div className="empty-icon"><PackageOpen size={24} /></div>
      <h2>{title}</h2>
      {description && <p>{description}</p>}
      {action}
    </div>
  )
}

const missing = {
  product: { label: 'Produto não encontrado', to: '/produtos', action: 'Voltar à listagem' },
  order: { label: 'Pedido não encontrado', to: '/pedidos', action: 'Voltar à listagem' },
  customer: { label: 'Cliente não encontrado', to: '/clientes', action: 'Voltar à listagem' },
  cart: { label: 'Carrinho não encontrado', to: '/carrinhos-abandonados', action: 'Voltar à listagem' },
  page: { label: 'Página não encontrada', to: '/visao-geral', action: 'Voltar ao início' },
}

export function MissingPage({ type = 'page' }: { type?: keyof typeof missing }) {
  const { label, to, action } = missing[type]
  return <section className="panel"><EmptyState title={label} description="Confira o endereço ou volte ao painel."
    action={<Link className="button button-primary" to={to}>{action}</Link>} /></section>
}

export function Badge({ children, tone, dot = true }: { children: ReactNode; tone: Tone; dot?: boolean }) {
  return <span className={`badge tone-${tone}${dot ? ' badge-dot' : ''}`}>{children}</span>
}

export function FilterGroup({ label, selected, options, onSelect }: {
  label: string
  selected: string
  options: readonly { value: string; label: string; count?: number }[]
  onSelect: (value: string) => void
}) {
  return <div className="filter-group" role="group" aria-label={label}>
    {options.map(({ value, label: text, count }) => (
      <button key={value} className="filter-button" type="button" aria-pressed={selected === value} onClick={() => onSelect(value)}>
        {text}{count !== undefined && <span className="metric">{count}</span>}
      </button>
    ))}
  </div>
}

export function searchKey(value: string) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR').trim()
}

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const money = (cents: number) => currency.format(cents / 100)

export function listLocation(state: unknown, path: string, ...otherPaths: string[]) {
  if (typeof state !== 'object' || state === null || !('returnTo' in state)) return path
  const { returnTo } = state
  if (typeof returnTo !== 'string') return path
  return [path, ...otherPaths].some((route) => returnTo === route || returnTo.startsWith(route + '?')) ? returnTo : path
}
