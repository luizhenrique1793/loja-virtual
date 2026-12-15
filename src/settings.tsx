import { ChevronRight, CircleDollarSign, FileText, Receipt, ShieldCheck, Globe2, LayoutGrid, Palette, Plus, ShoppingBag, Store, Truck, Wallet } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAccess } from './access'
import { settingsStore, type InstitutionalPage } from './settings-store'
import { Badge, EmptyState, Notice, PageHeading, PanelHeading } from './ui'

const settingsPath = '/configuracoes'
const pagesPath = settingsPath + '/paginas-institucionais'

function formFields(event: FormEvent<HTMLFormElement>) {
  event.preventDefault()
  const data = new FormData(event.currentTarget)
  return (name: string) => String(data.get(name) ?? '').trim()
}

export function StoreSettings() {
  const { can } = useAccess()
  const sections = [
    { title: 'Informações da loja', to: settingsPath + '/informacoes', icon: Store, description: 'Identificação, canais de atendimento e origem dos envios.' },
    { title: 'Domínios', to: settingsPath + '/dominios', icon: Globe2, description: 'Endereços da vitrine e escolha do domínio principal.' },
    { title: 'Produtos e vitrine', to: settingsPath + '/produtos', icon: LayoutGrid, description: 'Exibição do catálogo, preço, estoque e variações.' },
    { title: 'Cadastro e compra', to: settingsPath + '/compra', icon: ShoppingBag, description: 'Cadastro de clientes, carrinho, cancelamento e frete.' },
    { title: 'Pagamentos', to: settingsPath + '/pagamentos', icon: Wallet, description: 'Pix, cartão, boleto e prévia da finalização da compra.' },
    { title: 'Frete e envio', to: settingsPath + '/frete', icon: Truck, description: 'Entrega por CEP, retirada na loja e regras de frete grátis.' },
    { title: 'Temas da loja', to: settingsPath + '/temas', icon: Palette, description: 'Edite a página inicial e confira a prévia da vitrine e do checkout.' },
    { title: 'Notas fiscais', to: settingsPath + '/notas-fiscais', icon: Receipt, description: 'Emitente, numeração, naturezas de operação e certificado digital A1.' },
    ...(can('financeiro') ? [{ title: 'Custos e taxas', to: settingsPath + '/custos', icon: CircleDollarSign, description: 'Imposto, taxas de pagamento, comissões dos canais e custos de envio para a margem.' }] : []),
    { title: 'Páginas institucionais', to: pagesPath, icon: FileText, description: 'Sobre a loja, Como comprar e Trocas e devoluções.' },
    ...(can('usuarios') ? [{ title: 'Usuários e permissões', to: settingsPath + '/usuarios', icon: ShieldCheck, description: 'Convites, perfis de acesso e permissões por área.' }] : []),
  ]
  return <>
    <PageHeading title="Configurações" description="Gerencie as informações e as preferências da sua loja virtual." />
    <nav className="settings-grid" aria-label="Áreas de configuração">
      {sections.map(({ title, to, icon: Icon, description }) => <Link className="panel settings-card" key={to} to={to}>
        <span className="section-icon tone-purple" aria-hidden="true"><Icon size={18} /></span>
        <span><strong>{title}</strong><small>{description}</small></span>
        <ChevronRight size={18} aria-hidden="true" />
      </Link>)}
    </nav>
  </>
}

export function InstitutionalPages() {
  const { state } = useLocation()
  let pages: InstitutionalPage[] | undefined
  try {
    pages = settingsStore.readPages()
  } catch {
    // Show a read error and suspend edits if the local data is unavailable.
  }

  return <>
    <Link className="back-link" to={settingsPath}>Voltar às configurações</Link>
    <PageHeading title="Páginas institucionais" description="Crie e edite as páginas de conteúdo da loja."
      action={pages && <Link className="button button-primary" to={pagesPath + '/nova'}><Plus size={18} aria-hidden="true" /> Nova página</Link>} />
    {state?.saved && <Notice>Página salva neste navegador.</Notice>}
    {!pages ? <Notice tone="error">Não foi possível carregar as páginas neste navegador.</Notice>
      : pages.length === 0 ? <section className="panel"><EmptyState title="Nenhuma página cadastrada" /></section>
      : <section className="panel table-wrap" aria-label="Lista de páginas institucionais">
        <table className="record-table" aria-label="Páginas institucionais">
          <thead><tr><th scope="col">Página</th><th scope="col">Endereço</th><th scope="col">Situação local</th></tr></thead>
          <tbody>{pages.map((page) => <tr key={page.id}>
            <th scope="row" className="record-primary"><Link to={pagesPath + '/' + page.id + '/editar'} aria-label={`Editar página ${page.title}`}>{page.title}</Link></th>
            <td data-label="Endereço"><span className="code settings-slug">/{page.slug}</span></td>
            <td data-label="Situação local"><Badge tone={page.status === 'ativa' ? 'green' : 'amber'}>{page.status === 'ativa' ? 'Ativa' : 'Rascunho'}</Badge></td>
          </tr>)}</tbody>
        </table>
      </section>}
  </>
}

export function InstitutionalPageEditor() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  let page: InstitutionalPage | undefined
  let readError = ''
  try {
    const pages = settingsStore.readPages()
    page = pages.find((item) => item.id === id)
    if (id && !page) readError = 'Página não encontrada.'
  } catch {
    readError = 'Não foi possível carregar as páginas neste navegador.'
  }

  function save(event: FormEvent<HTMLFormElement>) {
    const field = formFields(event)
    try {
      settingsStore.savePage({
        title: field('title'),
        slug: field('slug'),
        content: field('content'),
        status: field('status') === 'ativa' ? 'ativa' : 'rascunho',
      }, id)
      navigate(pagesPath, { replace: true, state: { saved: true } })
    } catch (error) {
      setError(error instanceof Error && !(error instanceof DOMException) ? error.message : 'Não foi possível salvar a página neste navegador.')
    }
  }

  return <>
    <Link className="back-link" to={pagesPath}>Voltar às páginas institucionais</Link>
    <PageHeading title={id ? 'Editar página institucional' : 'Nova página institucional'} description="As alterações ficam salvas localmente neste navegador." />
    {readError ? <Notice tone="error">{readError}</Notice> : <form className="editor-form" key={id ?? 'new'} onSubmit={save} onChange={() => setError('')}>
      <section className="panel" aria-labelledby="institutional-page">
        <PanelHeading id="institutional-page" title="Dados da página" icon={<FileText size={17} />} />
        <div className="form-grid settings-page-grid">
          <label className="field span-two">Título da página<input name="title" defaultValue={page?.title} required maxLength={120} /></label>
          <label className="field">Endereço da página
            <input name="slug" defaultValue={page?.slug} required maxLength={100} placeholder="sobre-a-loja"
              aria-describedby="slug-hint" autoCapitalize="none" spellCheck={false} />
            <span className="settings-field-help" id="slug-hint">Use letras minúsculas sem acentos, números e hífens entre palavras.</span>
          </label>
          <label className="field">Situação local
            <select name="status" defaultValue={page?.status ?? 'rascunho'}><option value="rascunho">Rascunho</option><option value="ativa">Ativa</option></select>
          </label>
          <label className="field span-two">Conteúdo da página<textarea name="content" defaultValue={page?.content} rows={8} maxLength={10000} /></label>
        </div>
      </section>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="form-actions">
        <Link className="button button-secondary" to={pagesPath}>Cancelar</Link>
        <button className="button button-primary" type="submit">Salvar página</button>
      </div>
    </form>}
  </>
}
