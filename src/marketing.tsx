import {
  BadgePercent, Bot, Code2, Download, FileSearch, FolderOpen, Megaphone, MessageSquareText, Network, ScanSearch, ShoppingBag, ShoppingCart, Tag, Ticket, TrendingUp,
} from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useAccess } from './access'
import { useCategories } from './category-store'
import { readDomains } from './domain-settings'
import {
  campaignProductsReport, categoryViewsReport, clearEvents, couponReport, defaultRobots, discountReport, inPeriod, productViewsReport, readEvents,
  robotsIssues, searchReport, seoLimits, seoStore, sitemapUrls, sitemapXml, visitsReport, type SeoSettings,
} from './marketing-store'
import { useCatalog } from './products'
import { settingsStore } from './settings-store'
import { DateField, EmptyState, MissingPage, Notice, PageHeading, PanelHeading, Stat, money } from './ui'

const marketingPath = '/marketing'
const reportsPath = marketingPath + '/relatorios'

type Card = { title: string; description: string; to: string; icon: typeof Tag; tab: Exclude<Tab, 'todos'> }
const tabs = { todos: 'Todos', vendas: 'Vendas', trafego: 'Tráfego', engajamento: 'Engajamento', retencao: 'Retenção', relatorios: 'Relatórios' } as const
type Tab = keyof typeof tabs

const reports = {
  'visitas-conversao': { title: 'Visitas e conversão', description: 'Acessos à loja e quantos resultaram em pedidos.', icon: TrendingUp },
  'visitas-produtos': { title: 'Visitas em produtos', description: 'Produtos mais visualizados e unidades vendidas.', icon: ShoppingBag },
  'visitas-categorias': { title: 'Visitas em categorias', description: 'Categorias que mais atraem visitantes.', icon: FolderOpen },
  cupons: { title: 'Cupons', description: 'Uso e impacto dos cupons nas vendas.', icon: Ticket },
  'busca-com-resultado': { title: 'Busca com resultado', description: 'Termos buscados que encontraram produtos.', icon: FileSearch },
  'busca-sem-resultado': { title: 'Busca sem resultado', description: 'Termos sem produtos: possíveis lacunas no catálogo.', icon: ScanSearch },
  descontos: { title: 'Descontos', description: 'Promoções e descontos que mais convertem.', icon: BadgePercent },
  'produto-campanha': { title: 'Produto por campanha', description: 'Vendas de produtos em campanhas de desconto progressivo.', icon: Megaphone },
} as const
type ReportId = keyof typeof reports

const cards: Card[] = [
  { title: 'Cupons', description: 'Códigos de desconto para produtos e frete.', to: '/cupons', icon: Ticket, tab: 'vendas' },
  { title: 'Descontos progressivos', description: 'Faixas de desconto por quantidade ou valor.', to: '/promocoes/progressivos', icon: BadgePercent, tab: 'vendas' },
  { title: 'Metatags', description: 'Título, palavras-chave e descrição da loja.', to: marketingPath + '/seo/metatags', icon: Code2, tab: 'trafego' },
  { title: 'Sitemap', description: 'XML com as páginas públicas da loja.', to: marketingPath + '/seo/sitemap', icon: Network, tab: 'trafego' },
  { title: 'Robots', description: 'Regras para mecanismos de busca.', to: marketingPath + '/seo/robots', icon: Bot, tab: 'trafego' },
  { title: 'Avaliações', description: 'Moderação das avaliações dos produtos.', to: '/avaliacoes', icon: MessageSquareText, tab: 'engajamento' },
  { title: 'Carrinhos abandonados', description: 'Sacolas que não viraram pedido.', to: '/carrinhos-abandonados', icon: ShoppingCart, tab: 'retencao' },
  ...(Object.entries(reports) as [ReportId, (typeof reports)[ReportId]][]).map(([id, report]) => ({ ...report, to: `${reportsPath}/${id}`, tab: 'relatorios' as const })),
]

export function MarketingHub() {
  const [params, setParams] = useSearchParams()
  const { can } = useAccess()
  const tab = (Object.hasOwn(tabs, params.get('aba') ?? '') ? params.get('aba') : 'todos') as Tab
  // Atalhos para áreas de outros módulos aparecem só quando o perfil tem acesso a elas.
  const allowed = (card: Card) => card.to === '/cupons' || card.to.startsWith('/promocoes') ? can('promocoes')
    : card.to === '/avaliacoes' ? can('avaliacoes') : card.to === '/carrinhos-abandonados' ? can('clientes') : true
  const shown = cards.filter((card) => (tab === 'todos' || card.tab === tab) && allowed(card))
  return <>
    <PageHeading title="Marketing" description="Promoções, SEO, engajamento e relatórios de desempenho da loja." />
    <div className="marketing-tabs" role="tablist" aria-label="Áreas de marketing">
      {(Object.keys(tabs) as Tab[]).map((id) => <button key={id} type="button" role="tab" aria-selected={tab === id}
        onClick={() => setParams(id === 'todos' ? {} : { aba: id }, { replace: true })}>{tabs[id]}</button>)}
    </div>
    <nav className="marketing-grid" aria-label={tabs[tab]}>
      {shown.map(({ title, description, to, icon: Icon }) => <Link key={to} className="panel marketing-card" to={to}>
        <span className="section-icon tone-purple" aria-hidden="true"><Icon size={18} /></span>
        <span><strong>{title}</strong><small>{description}</small></span>
      </Link>)}
    </nav>
  </>
}

const errorText = (cause: unknown, fallback: string) => cause instanceof Error && !(cause instanceof DOMException) ? cause.message : fallback
const domain = () => readDomains()?.primary ?? 'loja.example.com'

function download(name: string, type: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = Object.assign(document.createElement('a'), { href: url, download: name })
  link.click()
  URL.revokeObjectURL(url)
}

function useSeo() {
  const [settings] = useState<SeoSettings | undefined>(() => { try { return seoStore.read(domain()) } catch { return undefined } })
  return settings
}

function Counter({ value, limit }: { value: string; limit: number }) {
  return <span className={`settings-field-help${value.length > limit ? ' field-hint' : ''}`}>{value.length} de {limit} caracteres recomendados</span>
}

export function SeoMetatags() {
  const settings = useSeo()
  const { can } = useAccess()
  const [title, setTitle] = useState(settings?.title ?? '')
  const [description, setDescription] = useState(settings?.description ?? '')
  const [keywords, setKeywords] = useState(settings?.keywords ?? '')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  if (!settings) return <section className="panel"><EmptyState title="Configurações de SEO indisponíveis" /></section>

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice('')
    setError('')
    try {
      seoStore.save({ ...seoStore.read(domain()), title: title.trim(), description: description.trim(), keywords: keywords.trim() })
      setNotice('Metatags salvas neste navegador.')
    } catch (cause) {
      setError(errorText(cause, 'Não foi possível salvar as metatags.'))
    }
  }

  return <>
    <Link className="back-link" to={marketingPath + '?aba=trafego'}>Voltar ao marketing</Link>
    <PageHeading title="Metatags" description="Como a página inicial da loja aparece nos buscadores e ao compartilhar links." />
    {notice && <Notice>{notice}</Notice>}
    <form className="editor-form" onSubmit={submit}>
      <fieldset className="form-scope" disabled={!can('marketing', 'editar')}>
        <section className="panel form-panel">
          <PanelHeading title="Página inicial" icon={<Code2 size={20} />} />
          <div className="form-grid">
            <label className="field span-two">Título<input value={title} maxLength={seoLimits.title * 2} required onChange={(event) => setTitle(event.target.value)} />
              <Counter value={title} limit={seoLimits.title} /></label>
            <label className="field span-two">Descrição<textarea rows={3} value={description} maxLength={seoLimits.description * 2} onChange={(event) => setDescription(event.target.value)} />
              <Counter value={description} limit={seoLimits.description} /></label>
            <label className="field span-two">Palavras-chave<input value={keywords} maxLength={seoLimits.keywords} placeholder="Separadas por vírgula" onChange={(event) => setKeywords(event.target.value)} />
              <span className="settings-field-help">Os principais buscadores dão pouco peso a palavras-chave; título e descrição importam mais.</span></label>
          </div>
        </section>
        <section className="panel form-panel" aria-labelledby="seo-preview">
          <PanelHeading id="seo-preview" title="Prévia no buscador" icon={<FileSearch size={20} />} />
          <div className="seo-preview">
            <small>https://{domain()}</small>
            <strong>{title.trim().slice(0, seoLimits.title) || 'Título da loja'}{title.trim().length > seoLimits.title ? '…' : ''}</strong>
            <p>{description.trim().slice(0, seoLimits.description) || 'Descrição da loja.'}{description.trim().length > seoLimits.description ? '…' : ''}</p>
          </div>
        </section>
        <p className="settings-field-help">Produtos e categorias usam o nome e a descrição do cadastro. Metatags próprias por produto ficam para uma próxima etapa.</p>
      </fieldset>
      {error && <Notice tone="error">{error}</Notice>}
      {can('marketing', 'editar') && <div className="form-actions"><button className="button button-primary" type="submit">Salvar metatags</button></div>}
    </form>
  </>
}

export function SeoSitemap() {
  const { products } = useCatalog()
  const categories = useCategories() ?? []
  let pages: ReturnType<typeof settingsStore.readPages> = []
  try { pages = settingsStore.readPages() } catch { /* Sem páginas, o sitemap segue com o restante. */ }
  const host = domain()
  const urls = sitemapUrls(host, products, categories, pages)
  const xml = sitemapXml(urls)
  return <>
    <Link className="back-link" to={marketingPath + '?aba=trafego'}>Voltar ao marketing</Link>
    <PageHeading title="Sitemap" description={`Gerado a partir do catálogo, das categorias e das páginas publicadas. Na loja publicada fica em https://${host}/sitemap.xml.`}
      action={<button type="button" className="button button-secondary" onClick={() => download('sitemap.xml', 'application/xml', xml)}><Download size={17} aria-hidden="true" /> Baixar XML</button>} />
    <section className="stats stats-compact" aria-label="Resumo do sitemap">
      <Stat label="Endereços" value={urls.length} />
      <Stat label="Produtos ativos" value={products.filter((item) => item.status === 'ativo').length} />
      <Stat label="Categorias ativas" value={categories.filter((item) => item.active).length} />
    </section>
    <section className="panel table-wrap" aria-label="Endereços do sitemap">
      <table className="record-table" aria-label="Endereços">
        <thead><tr><th scope="col">Endereço</th><th scope="col">Origem</th></tr></thead>
        <tbody>{urls.map((url) => <tr key={url.loc}><th scope="row" className="record-primary code seo-url">{url.loc}</th><td data-label="Origem">{url.kind}</td></tr>)}</tbody>
      </table>
    </section>
    <p className="settings-field-help">Os endereços seguem o padrão previsto para a vitrine publicada (/produto, /categoria). O servidor deve gerar o arquivo e atualizá-lo quando o catálogo mudar.</p>
  </>
}

export function SeoRobots() {
  const settings = useSeo()
  const { can } = useAccess()
  const [text, setText] = useState(settings?.robots ?? '')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  if (!settings) return <section className="panel"><EmptyState title="Configurações de SEO indisponíveis" /></section>
  const issues = robotsIssues(text)
  const editable = can('marketing', 'editar')

  function save() {
    setNotice('')
    setError('')
    try {
      seoStore.save({ ...seoStore.read(domain()), robots: text })
      setNotice('robots.txt salvo neste navegador.')
    } catch (cause) {
      setError(errorText(cause, 'Não foi possível salvar o robots.txt.'))
    }
  }

  return <>
    <Link className="back-link" to={marketingPath + '?aba=trafego'}>Voltar ao marketing</Link>
    <PageHeading title="Robots" description="Regras que orientam os mecanismos de busca sobre o que rastrear na loja." />
    {notice && <Notice>{notice}</Notice>}
    <section className="panel form-panel">
      <PanelHeading title="robots.txt" icon={<Bot size={20} />} />
      <div className="form-grid">
        <label className="field span-two">Conteúdo<textarea className="code robots-text" rows={10} value={text} readOnly={!editable} spellCheck={false} onChange={(event) => setText(event.target.value)} /></label>
        {issues.length > 0 && <ul className="field-hint span-two robots-issues">{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>}
        <p className="settings-field-help span-two">Bloquear a loja inteira (Disallow: /) tira os produtos dos buscadores. Checkout e área do cliente costumam ficar bloqueados.</p>
      </div>
    </section>
    {error && <Notice tone="error">{error}</Notice>}
    <div className="form-actions">
      <button type="button" className="button button-secondary" onClick={() => download('robots.txt', 'text/plain', text)}><Download size={17} aria-hidden="true" /> Baixar</button>
      {editable && <button type="button" className="button button-secondary" onClick={() => setText(defaultRobots(domain()))}>Restaurar padrão</button>}
      {editable && <button type="button" className="button button-primary" disabled={issues.length > 0} onClick={save}>Salvar</button>}
    </div>
  </>
}

const percent = (value: number) => value.toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 })

export function MarketingReport() {
  const { report } = useParams()
  const [params, setParams] = useSearchParams()
  const [events, setEvents] = useState(readEvents)
  const [reset, setReset] = useState(0)
  const { can } = useAccess()
  if (!report || !Object.hasOwn(reports, report)) return <MissingPage />
  const id = report as ReportId
  const meta = reports[id]
  const from = params.get('inicio') ?? ''
  const to = params.get('fim') ?? ''
  const scoped = from && to && from > to ? [] : inPeriod(events, from, to)

  function period(changes: Record<string, string>) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next, { replace: true })
  }

  return <>
    <Link className="back-link" to={marketingPath + '?aba=relatorios'}>Voltar aos relatórios</Link>
    <PageHeading title={meta.title} description={meta.description} />
    <Notice tone="error" role="status">Dados registrados neste navegador pela Loja Teste. Navegue e compre na vitrine para alimentar os relatórios.</Notice>
    <section className="panel">
      <div className="filters order-search report-filters">
        <DateField key={`from-${reset}`} label="Data inicial" value={from} onChange={(value) => period({ inicio: value })} />
        <DateField key={`to-${reset}`} label="Data final" value={to} onChange={(value) => period({ fim: value })} />
        <div className="report-actions">
          {(from || to) && <button type="button" className="text-button" onClick={() => { setReset((value) => value + 1); period({ inicio: '', fim: '' }) }}>Todo o período</button>}
          {can('marketing', 'editar') && events.length > 0 && <button type="button" className="text-button" onClick={() => { clearEvents(); setEvents([]) }}>Limpar dados de teste</button>}
        </div>
      </div>
      <ReportBody id={id} events={scoped} />
    </section>
  </>
}

function ReportTable({ label, head, rows }: { label: string; head: string[]; rows: (string | number)[][] }) {
  if (!rows.length) return <EmptyState title="Sem dados no período" description="Os eventos aparecem depois de navegar ou comprar na Loja Teste." />
  return <div className="table-wrap"><table className="record-table" aria-label={label}>
    <thead><tr>{head.map((title, index) => <th scope="col" key={title} className={index ? 'align-end' : undefined}>{title}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, column) => column === 0
      ? <th scope="row" key={column} className="record-primary">{cell}</th>
      : <td key={column} data-label={head[column]} className="align-end metric">{cell}</td>)}</tr>)}</tbody>
  </table></div>
}

function ReportBody({ id, events }: { id: ReportId; events: ReturnType<typeof readEvents> }) {
  switch (id) {
    case 'visitas-conversao': {
      const data = visitsReport(events)
      return <>
        <section className="stats stats-compact report-stats" aria-label="Resumo">
          <Stat label="Visitas" value={data.visits} />
          <Stat label="Pedidos" value={data.orders} />
          <Stat label="Conversão" value={data.visits ? percent(data.orders / data.visits) : '—'} />
        </section>
        <ReportTable label="Visitas por dia" head={['Dia', 'Visitas', 'Pedidos', 'Conversão', 'Receita']}
          rows={data.byDay.map((row) => [row.day.split('-').reverse().join('/'), row.visits, row.orders, row.visits ? percent(row.orders / row.visits) : '—', money(row.revenue)])} />
      </>
    }
    case 'visitas-produtos': return <ReportTable label="Visitas em produtos" head={['Produto', 'Visualizações', 'Unidades vendidas', 'Conversão']}
      rows={productViewsReport(events).map((row) => [row.name, row.views, row.units, row.views ? percent(row.units / row.views) : '—'])} />
    case 'visitas-categorias': return <ReportTable label="Visitas em categorias" head={['Categoria', 'Visualizações']}
      rows={categoryViewsReport(events).map((row) => [row.name, row.views])} />
    case 'cupons': return <ReportTable label="Cupons" head={['Cupom', 'Pedidos', 'Desconto concedido', 'Receita']}
      rows={couponReport(events).map((row) => [row.code, row.orders, money(row.discount), money(row.revenue)])} />
    case 'busca-com-resultado':
    case 'busca-sem-resultado': {
      const withResults = id === 'busca-com-resultado'
      return <ReportTable label="Buscas" head={withResults ? ['Termo', 'Buscas', 'Produtos encontrados'] : ['Termo', 'Buscas']}
        rows={searchReport(events, withResults).map((row) => withResults ? [row.term, row.count, row.results] : [row.term, row.count])} />
    }
    case 'descontos': return <ReportTable label="Descontos" head={['Promoção', 'Tipo', 'Pedidos', 'Participação', 'Desconto', 'Receita']}
      rows={discountReport(events).map((row) => [row.name, row.kind, row.orders, percent(row.share), money(row.discount), money(row.revenue)])} />
    case 'produto-campanha': return <ReportTable label="Produto por campanha" head={['Produto', 'Campanha', 'Unidades', 'Receita']}
      rows={campaignProductsReport(events).map((row) => [row.product, row.campaign, row.units, money(row.revenue)])} />
  }
}
