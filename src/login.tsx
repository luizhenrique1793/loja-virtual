import { FlaskConical, LogIn, Store } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useAccess } from './access'
import { accessRoles, firstAllowedPath, moduleForPath, allows } from './access-store'
import { Notice } from './ui'

/** Destino após o login: o endereço pedido, se for do painel e permitido; senão, a primeira área liberada. */
function safeReturn(value: string | null) {
  return value && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/entrar') ? value : ''
}

function AuthShell({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return <div className="auth-page">
    <main className="auth-card" aria-labelledby="auth-title">
      <div className="auth-brand"><span className="brand-mark"><Store size={19} aria-hidden="true" /></span><strong>Raríssimo Shop</strong></div>
      <h1 id="auth-title">{title}</h1>
      <p className="auth-description">{description}</p>
      {children}
    </main>
    <p className="auth-footnote"><FlaskConical size={15} aria-hidden="true" /> Ambiente de demonstração. Não use senhas reais.</p>
  </div>
}

export function LoginPage() {
  const { user, users, login, unavailable } = useAccess()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const target = safeReturn(params.get('r'))
  useEffect(() => { document.title = 'Entrar | Raríssimo Shop' }, [])

  const destination = (current: NonNullable<typeof user>) => {
    const module = target ? moduleForPath(target.split('?')[0]) : undefined
    return target && (!module || allows(current, module)) ? target : firstAllowedPath(current)
  }
  if (user) return <Navigate to={destination(user)} replace />

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      navigate(destination(login(email, password)), { replace: true })
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof DOMException) ? cause.message : 'Não foi possível entrar neste navegador.')
    }
  }

  const demoUsers = users.filter((item) => item.status === 'ativo')
  return <AuthShell title="Entrar no painel" description="Acesse a administração da sua loja virtual.">
    {params.get('saiu') && <Notice>Você saiu do painel.</Notice>}
    {unavailable && <Notice tone="error">Não foi possível ler os usuários neste navegador.</Notice>}
    <form className="auth-form" onSubmit={submit} noValidate>
      <label className="field">E-mail<input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
      <label className="field">Senha<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
      <div className="auth-row"><Link className="text-button" to="/recuperar-senha">Esqueci minha senha</Link></div>
      {error && <Notice tone="error">{error}</Notice>}
      <button className="button button-primary" type="submit"><LogIn size={18} aria-hidden="true" /> Entrar</button>
    </form>
    {demoUsers.length > 0 && <section className="auth-demo" aria-labelledby="auth-demo-title">
      <h2 id="auth-demo-title">Contas de demonstração</h2>
      <p>Qualquer senha é aceita. Escolha um perfil para testar as permissões.</p>
      <ul>{demoUsers.map((item) => <li key={item.id}>
        <button type="button" className="text-button" onClick={() => { setEmail(item.email); setPassword('demo'); setError('') }}>{item.email}</button>
        <span>{accessRoles[item.role].label}</span>
      </li>)}</ul>
    </section>}
  </AuthShell>
}

export function PasswordRecoveryPage() {
  const [sent, setSent] = useState(false)
  useEffect(() => { document.title = 'Recuperar senha | Raríssimo Shop' }, [])
  return <AuthShell title="Recuperar senha" description="Informe o e-mail de acesso. Enviaremos um link para criar uma nova senha.">
    {sent ? <>
      <Notice>Se o e-mail estiver cadastrado, você receberá as instruções em instantes. Nesta demonstração, nenhum e-mail é enviado.</Notice>
      <Link className="button button-secondary" to="/entrar">Voltar ao login</Link>
    </> : <form className="auth-form" onSubmit={(event) => { event.preventDefault(); setSent(true) }}>
      <label className="field">E-mail<input type="email" autoComplete="username" required /></label>
      <button className="button button-primary" type="submit">Enviar link</button>
      <Link className="text-button auth-back" to="/entrar">Voltar ao login</Link>
    </form>}
  </AuthShell>
}
