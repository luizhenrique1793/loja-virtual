import type { Product } from './catalog'
import type { Category } from './category-store'
import type { InstitutionalPage } from './settings-store'

// SEO da loja e eventos de navegação usados pelos relatórios de marketing.
// Demonstração: os eventos da Loja Teste ficam neste navegador. Na operação, o backend recebe os eventos
// (ou usa uma ferramenta de analytics), deduplica, aplica consentimento (LGPD) e agrega por período.

export interface SeoSettings {
  title: string
  description: string
  keywords: string
  robots: string
}

export const seoLimits = { title: 60, description: 160, keywords: 255, robots: 5000 } as const

export const defaultRobots = (domain: string) => `User-agent: *
Disallow: /checkout
Disallow: /conta
Allow: /

Sitemap: https://${domain}/sitemap.xml`

const seoKey = 'rarissimo-shop:seo:v1'

export const seoStore = {
  read(domain: string): SeoSettings {
    const raw = localStorage.getItem(seoKey)
    const defaults: SeoSettings = { title: 'Raríssimo Shop', description: 'Acessórios para jogos, organização e dia a dia.', keywords: '', robots: defaultRobots(domain) }
    if (raw === null) return defaults
    const stored: unknown = JSON.parse(raw)
    if (typeof stored !== 'object' || stored === null) throw new Error('Configurações de SEO inválidas.')
    return { ...defaults, ...stored as Partial<SeoSettings> }
  },
  save(settings: SeoSettings) {
    if (!settings.title.trim()) throw new Error('Informe o título da loja.')
    if (settings.title.length > seoLimits.title * 2) throw new Error('Use um título mais curto.')
    if (settings.description.length > seoLimits.description * 2) throw new Error('Use uma descrição mais curta.')
    const problem = robotsIssues(settings.robots)[0]
    if (problem) throw new Error(problem)
    localStorage.setItem(seoKey, JSON.stringify(settings))
  },
}

const robotsDirectives = ['user-agent', 'allow', 'disallow', 'sitemap', 'crawl-delay']

/** Linhas do robots.txt com diretiva desconhecida ou valor inválido. */
export function robotsIssues(text: string) {
  if (text.length > seoLimits.robots) return [`O robots.txt deve ter até ${seoLimits.robots} caracteres.`]
  const issues: string[] = []
  text.split('\n').forEach((raw, index) => {
    const line = raw.replace(/#.*/, '').trim()
    if (!line) return
    const [directive, ...rest] = line.split(':')
    const value = rest.join(':').trim()
    if (!robotsDirectives.includes(directive.trim().toLowerCase())) issues.push(`Linha ${index + 1}: diretiva “${directive.trim()}” não reconhecida.`)
    else if (directive.trim().toLowerCase() === 'sitemap' && !/^https:\/\/\S+$/.test(value)) issues.push(`Linha ${index + 1}: o sitemap deve ser uma URL https.`)
  })
  if (!/^\s*user-agent\s*:/im.test(text)) issues.push('Inclua ao menos uma linha User-agent.')
  return issues
}

const xmlEscape = (value: string) => value.replace(/[<>&'"]/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[char]!)

/** Endereços públicos da loja: página inicial, categorias ativas, produtos ativos e páginas publicadas. */
export function sitemapUrls(domain: string, products: Product[], categories: Category[], pages: InstitutionalPage[]) {
  const base = `https://${domain}`
  return [
    { loc: `${base}/`, kind: 'Página inicial' },
    ...categories.filter((item) => item.active).map((item) => ({ loc: `${base}/categoria/${encodeURIComponent(item.id)}`, kind: `Categoria · ${item.name}` })),
    ...products.filter((item) => item.status === 'ativo').map((item) => ({ loc: `${base}/produto/${encodeURIComponent(item.id)}`, kind: `Produto · ${item.name}` })),
    ...pages.filter((item) => item.status === 'ativa').map((item) => ({ loc: `${base}/${item.slug}`, kind: `Página · ${item.title}` })),
  ]
}

export const sitemapXml = (urls: { loc: string }[]) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `  <url><loc>${xmlEscape(url.loc)}</loc></url>`).join('\n')}
</urlset>`

/* Eventos da vitrine */

export interface PurchaseLine { productId: string; variantId?: string; name: string; quantity: number; revenue: number }
export type StoreEvent =
  | { type: 'visit'; date: string; session: string }
  | { type: 'product_view'; date: string; session: string; productId: string; name: string }
  | { type: 'category_view'; date: string; session: string; categoryId: string; name: string }
  | { type: 'search'; date: string; session: string; term: string; results: number }
  | {
    type: 'purchase'; date: string; session: string; orderId: string; total: number; lines: PurchaseLine[]
    coupon?: { code: string; discount: number }; campaign?: { id: string; name: string; discount: number }
  }

const eventsKey = 'rarissimo-shop:analytics:v1'
const sessionKey = 'rarissimo-shop:analytics-session'
const maxEvents = 5000

function session() {
  try {
    let id = sessionStorage.getItem(sessionKey)
    if (!id) {
      id = crypto.randomUUID()
      sessionStorage.setItem(sessionKey, id)
    }
    return id
  } catch {
    return 'sem-sessao'
  }
}

export function readEvents(): StoreEvent[] {
  try {
    const raw = localStorage.getItem(eventsKey)
    const stored: unknown = raw === null ? [] : JSON.parse(raw)
    return Array.isArray(stored) ? stored.filter((item): item is StoreEvent => typeof item === 'object' && item !== null && typeof item.type === 'string' && typeof item.date === 'string') : []
  } catch {
    return []
  }
}

type NewEvent = StoreEvent extends infer Event ? Event extends StoreEvent ? Omit<Event, 'date' | 'session'> : never : never

/** Registra um evento. Falhas de armazenamento são ignoradas para não atrapalhar a compra. */
export function trackEvent(event: NewEvent) {
  try {
    const current = session()
    const events = readEvents()
    if (event.type === 'visit' && events.some((item) => item.type === 'visit' && item.session === current)) return
    const next = [...events, { ...event, date: new Date().toISOString(), session: current } as StoreEvent].slice(-maxEvents)
    localStorage.setItem(eventsKey, JSON.stringify(next))
  } catch {
    // Sem armazenamento disponível, o evento é descartado.
  }
}

export function clearEvents() {
  localStorage.removeItem(eventsKey)
}

/* Agregações dos relatórios */

const dayOf = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' })
export const eventDay = (date: string) => dayOf.format(new Date(date))
export const inPeriod = (events: StoreEvent[], from: string, to: string) =>
  events.filter((event) => { const day = eventDay(event.date); return (!from || day >= from) && (!to || day <= to) })

function countBy<T>(items: T[], key: (item: T) => string, value: (item: T) => number = () => 1) {
  const map = new Map<string, number>()
  for (const item of items) map.set(key(item), (map.get(key(item)) ?? 0) + value(item))
  return map
}

export function visitsReport(events: StoreEvent[]) {
  const visits = events.filter((event) => event.type === 'visit')
  const purchases = events.filter((event) => event.type === 'purchase')
  const byDay = [...new Set([...visits, ...purchases].map((event) => eventDay(event.date)))].sort().reverse().map((day) => {
    const dayVisits = visits.filter((event) => eventDay(event.date) === day).length
    const dayPurchases = purchases.filter((event) => eventDay(event.date) === day)
    return { day, visits: dayVisits, orders: dayPurchases.length, revenue: dayPurchases.reduce((sum, event) => sum + event.total, 0) }
  })
  return { visits: visits.length, orders: purchases.length, revenue: purchases.reduce((sum, event) => sum + event.total, 0), byDay }
}

export function productViewsReport(events: StoreEvent[]) {
  const views = events.filter((event) => event.type === 'product_view')
  const sold = events.flatMap((event) => event.type === 'purchase' ? event.lines : [])
  const names = new Map(views.map((event) => [event.productId, event.name]))
  const viewCount = countBy(views, (event) => event.productId)
  const units = countBy(sold, (line) => line.productId, (line) => line.quantity)
  return [...new Set([...viewCount.keys(), ...units.keys()])].map((id) => ({
    id, name: names.get(id) ?? sold.find((line) => line.productId === id)?.name ?? id, views: viewCount.get(id) ?? 0, units: units.get(id) ?? 0,
  })).sort((a, b) => b.views - a.views || b.units - a.units)
}

export function categoryViewsReport(events: StoreEvent[]) {
  const views = events.filter((event) => event.type === 'category_view')
  const names = new Map(views.map((event) => [event.categoryId, event.name]))
  return [...countBy(views, (event) => event.categoryId)].map(([id, views]) => ({ id, name: names.get(id) ?? id, views })).sort((a, b) => b.views - a.views)
}

export function searchReport(events: StoreEvent[], withResults: boolean) {
  const searches = events.filter((event): event is Extract<StoreEvent, { type: 'search' }> => event.type === 'search' && (event.results > 0) === withResults)
  const normalized = (term: string) => term.trim().toLocaleLowerCase('pt-BR')
  const results = new Map<string, number>()
  for (const event of searches) results.set(normalized(event.term), event.results)
  return [...countBy(searches, (event) => normalized(event.term))].map(([term, count]) => ({ term, count, results: results.get(term) ?? 0 })).sort((a, b) => b.count - a.count)
}

export function couponReport(events: StoreEvent[]) {
  const purchases = events.filter((event): event is Extract<StoreEvent, { type: 'purchase' }> => event.type === 'purchase' && Boolean(event.coupon))
  const byCode = new Map<string, { code: string; orders: number; discount: number; revenue: number }>()
  for (const event of purchases) {
    const row = byCode.get(event.coupon!.code) ?? { code: event.coupon!.code, orders: 0, discount: 0, revenue: 0 }
    byCode.set(event.coupon!.code, { ...row, orders: row.orders + 1, discount: row.discount + event.coupon!.discount, revenue: row.revenue + event.total })
  }
  return [...byCode.values()].sort((a, b) => b.orders - a.orders)
}

export function discountReport(events: StoreEvent[]) {
  const purchases = events.filter((event): event is Extract<StoreEvent, { type: 'purchase' }> => event.type === 'purchase')
  const total = purchases.length
  const rows = new Map<string, { name: string; kind: string; orders: number; discount: number; revenue: number }>()
  for (const event of purchases) {
    const promo = event.coupon ? { key: `cupom:${event.coupon.code}`, name: event.coupon.code, kind: 'Cupom', discount: event.coupon.discount }
      : event.campaign ? { key: `campanha:${event.campaign.id}`, name: event.campaign.name, kind: 'Desconto progressivo', discount: event.campaign.discount }
        : { key: 'sem', name: 'Sem desconto', kind: '—', discount: 0 }
    const row = rows.get(promo.key) ?? { name: promo.name, kind: promo.kind, orders: 0, discount: 0, revenue: 0 }
    rows.set(promo.key, { ...row, orders: row.orders + 1, discount: row.discount + promo.discount, revenue: row.revenue + event.total })
  }
  return [...rows.values()].map((row) => ({ ...row, share: total ? row.orders / total : 0 })).sort((a, b) => b.orders - a.orders)
}

export function campaignProductsReport(events: StoreEvent[]) {
  const rows = new Map<string, { campaign: string; product: string; units: number; revenue: number }>()
  for (const event of events) {
    if (event.type !== 'purchase' || !event.campaign) continue
    for (const line of event.lines) {
      const key = `${event.campaign.id}:${line.productId}`
      const row = rows.get(key) ?? { campaign: event.campaign.name, product: line.name, units: 0, revenue: 0 }
      rows.set(key, { ...row, units: row.units + line.quantity, revenue: row.revenue + line.revenue })
    }
  }
  return [...rows.values()].sort((a, b) => b.revenue - a.revenue)
}
