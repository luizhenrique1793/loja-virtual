import { Mail, Plus, ShieldCheck, UserRound } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ReadOnlyNotice, useAccess } from './access'
import {
  accessLevels, accessModules, accessRoles, permissionsOf, userStatuses,
  type AccessLevel, type AccessModule, type AccessRole, type Permissions, type UserStatus,
} from './access-store'
import { Badge, EmptyState, MissingPage, Notice, PageHeading, PanelHeading } from './ui'

const usersPath = '/configuracoes/usuarios'
const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })
const modules = Object.keys(accessModules) as AccessModule[]
const levelMark: Record<AccessLevel, string> = { nenhum: '—', ver: 'Consultar', editar: 'Alterar' }

export function UserList() {
  const { users, user: current, can, unavailable } = useAccess()
  const { state } = useLocation()
  const editable = can('usuarios', 'editar')
  return <>
    <Link className="back-link" to="/configuracoes">Voltar às configurações</Link>
    <PageHeading title="Usuários e permissões" description="Convide pessoas para o painel e defina o que cada uma pode consultar ou alterar."
      action={editable && !unavailable && <Link className="button button-primary" to={usersPath + '/novo'}><Plus size={18} aria-hidden="true" /> Convidar usuário</Link>} />
    {typeof state?.notice === 'string' && <Notice>{state.notice}</Notice>}
    <ReadOnlyNotice module="usuarios" />
    {unavailable ? <section className="panel"><EmptyState title="Usuários locais indisponíveis" /></section> : <>
      <section className="panel table-wrap" aria-label="Usuários do painel">
        <table className="record-table" aria-label="Usuários">
          <thead><tr><th scope="col">Usuário</th><th scope="col">Perfil</th><th scope="col">Situação</th><th scope="col">Último acesso</th></tr></thead>
          <tbody>{users.map((item) => <tr key={item.id}>
            <th scope="row" className="record-primary">
              {editable ? <Link to={`${usersPath}/${item.id}`}>{item.name}</Link> : <span>{item.name}</span>}
              {item.id === current?.id && <span className="record-meta">Você</span>}
              <span className="record-meta">{item.email}</span>
            </th>
            <td data-label="Perfil">{accessRoles[item.role].label}</td>
            <td data-label="Situação"><Badge tone={userStatuses[item.status].tone}>{userStatuses[item.status].label}</Badge></td>
            <td data-label="Último acesso">{item.lastAccess ? <time dateTime={item.lastAccess}>{dateTime.format(new Date(item.lastAccess))}</time> : 'Nunca'}</td>
          </tr>)}</tbody>
        </table>
      </section>
      <section className="panel" aria-labelledby="roles-title">
        <PanelHeading id="roles-title" title="Perfis de acesso" icon={<ShieldCheck size={18} />} />
        <div className="table-wrap">
          <table className="record-table role-matrix" aria-label="Permissões de cada perfil">
            <thead><tr><th scope="col">Área</th>{(Object.keys(accessRoles) as AccessRole[]).filter((role) => role !== 'personalizado')
              .map((role) => <th scope="col" key={role}>{accessRoles[role].label}</th>)}</tr></thead>
            <tbody>{modules.map((module) => <tr key={module}>
              <th scope="row" className="record-primary">{accessModules[module].label}</th>
              {(Object.keys(accessRoles) as AccessRole[]).filter((role) => role !== 'personalizado').map((role) => {
                const level = accessRoles[role].permissions[module]
                return <td key={role} data-label={accessRoles[role].label} className={`role-level role-${level}`}>{levelMark[level]}</td>
              })}
            </tr>)}</tbody>
          </table>
        </div>
        <p className="detail-body settings-field-help">O perfil Personalizado permite escolher o nível de cada área. As permissões também precisam ser validadas pelo servidor.</p>
      </section>
    </>}
  </>
}

export function UserEditor() {
  const { id } = useParams()
  const { users, can, unavailable } = useAccess()
  const existing = users.find((item) => item.id === id)
  if (unavailable) return <section className="panel"><EmptyState title="Usuários locais indisponíveis" /></section>
  if (!can('usuarios', 'editar')) return <section className="panel"><EmptyState title="Sem permissão para alterar usuários"
    action={<Link className="button button-secondary" to={usersPath}>Voltar aos usuários</Link>} /></section>
  if (id && !existing) return <MissingPage />
  return <UserForm key={id ?? 'novo'} existing={existing} />
}

function UserForm({ existing }: { existing?: ReturnType<typeof useAccess>['users'][number] }) {
  const { user: current, saveUser } = useAccess()
  const navigate = useNavigate()
  const [role, setRole] = useState<AccessRole>(existing?.role ?? 'atendimento')
  const [permissions, setPermissions] = useState<Permissions>(() => existing ? permissionsOf(existing) : accessRoles.atendimento.permissions)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const isOwner = existing?.role === 'proprietario'
  const isSelf = existing?.id === current?.id
  const lockedRole = isOwner || isSelf
  const shown = role === 'personalizado' ? permissions : accessRoles[role].permissions

  function chooseRole(next: AccessRole) {
    // Ao mudar para Personalizado, parte das permissões do perfil atual.
    if (next === 'personalizado') setPermissions(accessRoles[role].permissions)
    setRole(next)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const data = new FormData(event.currentTarget)
    const field = (name: string) => String(data.get(name) ?? '')
    try {
      saveUser({
        id: existing?.id ?? crypto.randomUUID(), name: field('name'), email: field('email'), role,
        status: (field('status') || existing?.status || 'convidado') as UserStatus,
        ...(role === 'personalizado' && { permissions }),
      }, !existing)
      navigate(usersPath, { replace: true, state: { notice: existing ? 'Usuário atualizado neste navegador.' : 'Convite registrado. Na operação, a pessoa receberá um e-mail para criar a senha.' } })
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof DOMException) ? cause.message : 'Não foi possível salvar o usuário neste navegador.')
    }
  }

  return <>
    <Link className="back-link" to={usersPath}>Voltar aos usuários</Link>
    <PageHeading title={existing ? 'Editar usuário' : 'Convidar usuário'}
      description={existing ? `Atualize o acesso de ${existing.name}.` : 'A pessoa receberá um convite por e-mail para criar a própria senha.'} />
    <form className="editor-form" onSubmit={submit}>
      <section className="panel form-panel">
        <PanelHeading title="Dados de acesso" icon={<UserRound size={20} />} />
        <div className="form-grid">
          <label className="field">Nome<input name="name" defaultValue={existing?.name} required maxLength={80} /></label>
          <label className="field">E-mail<input name="email" type="email" defaultValue={existing?.email} required maxLength={120} autoComplete="off" /></label>
          {existing && <label className="field">Situação
            <select name="status" defaultValue={existing.status} disabled={isOwner || isSelf}>
              {existing.status === 'convidado' && <option value="convidado">Convite pendente</option>}
              {existing.status !== 'convidado' && <option value="ativo">Ativo</option>}
              <option value="inativo">{existing.status === 'convidado' ? 'Cancelar convite (inativo)' : 'Inativo'}</option>
            </select>
            {(isOwner || isSelf) && <span className="settings-field-help">{isOwner ? 'O proprietário permanece ativo.' : 'Você não pode alterar a própria situação.'}</span>}
          </label>}
          {existing?.status === 'convidado' && <div className="field"><span>Convite</span>
            <button type="button" className="button button-secondary" onClick={() => setNotice('Convite reenviado (simulado). Nenhum e-mail foi enviado nesta demonstração.')}>
              <Mail size={17} aria-hidden="true" /> Reenviar convite</button>
          </div>}
          {notice && <div className="span-two"><Notice>{notice}</Notice></div>}
        </div>
      </section>
      <section className="panel form-panel">
        <PanelHeading title="Perfil e permissões" icon={<ShieldCheck size={20} />} />
        <div className="form-grid">
          <fieldset className="role-options span-two" disabled={lockedRole}>
            <legend className="sr-only">Perfil de acesso</legend>
            {(Object.keys(accessRoles) as AccessRole[]).filter((item) => item !== 'proprietario' || isOwner).map((item) => <label key={item} className="stock-type-option">
              <input type="radio" name="role" checked={role === item} onChange={() => chooseRole(item)} />
              <span><strong>{accessRoles[item].label}</strong><small>{accessRoles[item].description}</small></span>
            </label>)}
          </fieldset>
          {lockedRole && <p className="settings-field-help span-two">{isOwner ? 'O perfil do proprietário não pode ser alterado.' : 'Você não pode alterar o próprio perfil.'}</p>}
          <div className="span-two table-wrap">
            <table className="record-table permission-table" aria-label="Permissões por área">
              <thead><tr><th scope="col">Área</th>{(Object.keys(accessLevels) as AccessLevel[]).map((level) => <th scope="col" key={level}>{accessLevels[level]}</th>)}</tr></thead>
              <tbody>{modules.map((module) => <tr key={module}>
                <th scope="row" className="record-primary">{accessModules[module].label}<span className="record-meta">{accessModules[module].description}</span></th>
                {(Object.keys(accessLevels) as AccessLevel[]).map((level) => <td key={level} data-label={accessLevels[level]}>
                  <input type="radio" name={`perm-${module}`} aria-label={`${accessModules[module].label}: ${accessLevels[level]}`}
                    checked={shown[module] === level} disabled={role !== 'personalizado' || lockedRole}
                    onChange={() => setPermissions({ ...permissions, [module]: level })} />
                </td>)}
              </tr>)}</tbody>
            </table>
          </div>
          {role !== 'personalizado' && <p className="settings-field-help span-two">Para escolher área por área, selecione o perfil Personalizado.</p>}
        </div>
      </section>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="form-actions"><Link className="button button-secondary" to={usersPath}>Cancelar</Link>
        <button className="button button-primary" type="submit">{existing ? 'Salvar usuário' : 'Enviar convite'}</button></div>
    </form>
  </>
}
