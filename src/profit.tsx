import { Banknote, Calculator, CircleDollarSign, Clock, Landmark, Percent, PlugZap, Plus, Receipt, Store, Trash2, TrendingDown, TrendingUp, Truck, Wallet } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { Link, NavLink, useLocation, useSearchParams } from 'react-router-dom'
import { useAccess } from './access'
import type { Product } from './catalog'
import { orderDay, orderTotals, type Order } from './order-data'
import { OrderStorageNotice, useOrders } from './order-view'
import { DecimalField } from './payment-rules'
import type { PaymentMethodId } from './payment-settings-store'
import { useCatalog } from './products'
import {
  channelLimit, costSettingsIssues, costSettingsStore, countsForProfit, defaultCostSettings, minimumPrice, orderProfit, ownStoreChannelId,
  percentLabel, percentLimit, simulatePrice, useCostSettings, type CostSettings, type CostSource, type OrderProfit, type SalesChannel,
} from './profit-store'
import { settlementIssues, settlementNet, settlementStatuses, settlementStore, useSettlements, type SettlementInput, type SettlementStatus } from './settlement-store'
import { useShipments } from './shipment-store'
import { useStockMovements } from './stock-store'
import { Badge, DateField, EmptyState, FilterGroup, Notice, PageHeading, PanelHeading, Stat, money, type Tone } from './ui'

const moneyLimit = 99_999_99
const sourceLabels: Record<CostSource, { label: string; tone: Tone }> = {
  confirmado: { label: 'Confirmado', tone: 'green' },
  estimado: { label: 'Estimado', tone: 'neutral' },
  faltando: { label: 'Sem dado', tone: 'red' },
}
const dayFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' })
const dayText = (day?: string) => day ? dayFormat.format(new Date(day + 'T12:00:00Z')) : '—'

/** Margem com sinal: valores negativos aparecem como prejuízo. */
const signedMoney = (cents: number) => cents < 0 ? `−${money(-cents)}` : money(cents)
const bpsOf = (margin: number, revenue: number) => revenue > 0 ? Math.round(margin * 10_000 / revenue) : 0
const errorText = (cause: unknown, fallback: string) => cause instanceof Error && !(cause instanceof DOMException) ? cause.message : fallback

function marginTone(profit: Pick<OrderProfit, 'margin' | 'belowTarget'>): Tone {
  return profit.margin < 0 ? 'red' : profit.belowTarget ? 'amber' : 'green'
}

/** Margem e repasse de todos os pedidos com os dados atuais de catálogo, estoque, expedição, repasses e taxas. */
function useProfits() {
  const { orders, unavailable } = useOrders()
  const { products } = useCatalog()
  const { movements } = useStockMovements()
  const { shipments } = useShipments()
  const { settlements, unavailable: settlementsUnavailable } = useSettlements()
  const { settings, unavailable: settingsUnavailable } = useCostSettings()
  const profits = useMemo(() => new Map(orders.map((order) => [order.id, orderProfit(order, {
    settings, products, movements,
    shipment: shipments.find((item) => item.orderId === order.id),
    settlement: settlements.find((item) => item.orderId === order.id),
  })])), [orders, products, movements, shipments, settlements, settings])
  return { orders, profits, settings, settlements, unavailable, settingsUnavailable, settlementsUnavailable }
}

// ---------------------------------------------------------------------------------------------------------------
// Painel no detalhe do pedido

export function OrderProfitPanel({ order }: { order: Order }) {
  const { profits, settings, settlements } = useProfits()
  const { can } = useAccess()
  const [editing, setEditing] = useState(false)
  const profit = profits.get(order.id)
  if (!profit) return null
  const settlement = settlements.find((item) => item.orderId === order.id)
  const pending = order.paymentStatus !== 'Pago'
  const editable = can('financeiro', 'editar') && settlement?.source !== 'integracao'
  return <section className="panel detail-panel profit-panel" aria-labelledby={`profit-${order.id}`}>
    <PanelHeading id={`profit-${order.id}`} title="Rentabilidade" icon={<CircleDollarSign size={19} />}
      action={order.status !== 'cancelado' && <Badge tone={marginTone(profit)}>{percentLabel(profit.marginBps)}</Badge>} />
    {order.status === 'cancelado' ? <p className="detail-body">Pedido cancelado: não entra na margem.</p> : <div className="detail-body">
      <dl className="profit-lines">
        <div className="profit-revenue"><dt>Valor da venda</dt><dd>{money(profit.revenue)}</dd></div>
        {profit.lines.map((line) => <div key={line.id}>
          <dt>{line.label}<small><span className={`profit-source profit-source-${line.source}`}>{sourceLabels[line.source].label}</span> · {line.detail}</small></dt>
          <dd>−{money(line.cents)}</dd>
        </div>)}
        <div className="profit-result"><dt>Margem de contribuição</dt><dd className={profit.margin < 0 ? 'profit-negative' : ''}>{signedMoney(profit.margin)}</dd></div>
      </dl>
      {profit.incomplete && <p className="field-hint">Há produtos sem custo cadastrado: a margem real é menor. Lance o custo em uma entrada de estoque.</p>}
      {!profit.incomplete && profit.margin < 0 && <p className="field-hint">Este pedido deu prejuízo.</p>}
      {!profit.incomplete && profit.margin >= 0 && profit.belowTarget && <p className="field-hint">Abaixo da margem mínima de {percentLabel(settings.targetMarginBps)}.</p>}
      {pending && <p className="field-note">Prevista: o pagamento ainda não foi confirmado.</p>}

      <div className="profit-payout">
        <div className="profit-payout-head">
          <strong>Repasse</strong>
          <Badge tone={profit.payout.source === 'estimado' ? 'neutral' : settlementStatuses[profit.payout.status].tone}>
            {profit.payout.source === 'estimado' ? 'Estimado' : settlementStatuses[profit.payout.status].label}</Badge>
        </div>
        <p><span className="profit-payout-value">{money(profit.payout.cents)}</span> líquido em <strong>{profit.payout.account}</strong></p>
        <p className="field-note">{profit.payout.source === 'estimado'
          ? `Previsão de liberação: ${dayText(profit.payout.releaseDate)}. Informe o valor que o canal repassou para a margem usar os números reais.`
          : `${profit.payout.status === 'a_liberar' ? 'Liberação prevista' : 'Liberado'} em ${dayText(profit.payout.releaseDate)} · ${profit.payout.origin === 'integracao' ? 'recebido pela integração' : 'informado manualmente'}.`}</p>
        {editable && !editing && !pending && <button type="button" className="button button-secondary" onClick={() => setEditing(true)}>{settlement ? 'Editar repasse' : 'Informar repasse'}</button>}
      </div>
      {editing && <SettlementForm order={order} channel={profit.channel} onClose={() => setEditing(false)} />}
      <p className="field-note">Valores estimados usam as taxas de <Link className="detail-link" to="/configuracoes/custos">Custos e taxas</Link>. Com as integrações, passam a ser os valores reais.</p>
    </div>}
  </section>
}

function SettlementForm({ order, channel, onClose }: { order: Order; channel: SalesChannel; onClose: () => void }) {
  const current = settlementStore.find(order.id)
  const commission = current?.fees.find((fee) => fee.label !== 'Taxa de pagamento')?.cents ?? 0
  const [draft, setDraft] = useState<SettlementInput>(() => current
    ? { orderId: order.id, grossCents: current.grossCents, fees: current.fees, shippingCents: current.shippingCents, account: current.account, status: current.status, releaseDate: current.releaseDate }
    : { orderId: order.id, grossCents: orderTotals(order).total, fees: [{ label: 'Comissão e tarifas', cents: 0 }, { label: 'Taxa de pagamento', cents: 0 }], shippingCents: 0, account: channel.account, status: 'a_liberar' })
  const [error, setError] = useState('')
  const fees = draft.fees.length >= 2 ? draft.fees : [{ label: 'Comissão e tarifas', cents: commission }, { label: 'Taxa de pagamento', cents: 0 }]
  const setFee = (index: number, cents: number) => setDraft({ ...draft, fees: fees.map((fee, position) => position === index ? { ...fee, cents } : fee) })
  const net = settlementNet({ ...draft, fees })
  const issues = settlementIssues({ ...draft, fees })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      settlementStore.save({ ...draft, fees })
      onClose()
    } catch (cause) {
      setError(errorText(cause, 'Não foi possível salvar o repasse.'))
    }
  }

  return <form className="profit-settlement-form" onSubmit={submit} aria-label="Repasse do canal">
    <p className="field-note">Copie os valores do extrato da venda em {channel.account || channel.name}. Com a integração, eles chegam sozinhos.</p>
    <DecimalField label="Valor da venda (R$)" value={draft.grossCents} limit={moneyLimit} onChange={(grossCents) => setDraft({ ...draft, grossCents })} />
    {fees.length > 2
      ? fees.map((fee, index) => <DecimalField key={index} label={`${fee.label} (R$)`} value={fee.cents} limit={moneyLimit} onChange={(cents) => setFee(index, cents)} />)
      : <>
        <DecimalField label="Comissão e tarifas do canal (R$)" value={fees[0].cents} limit={moneyLimit} onChange={(cents) => setFee(0, cents)} />
        <DecimalField label="Taxa de pagamento e parcelamento (R$)" value={fees[1].cents} limit={moneyLimit} onChange={(cents) => setFee(1, cents)} />
      </>}
    <DecimalField label="Frete descontado (R$)" value={draft.shippingCents} limit={moneyLimit} onChange={(shippingCents) => setDraft({ ...draft, shippingCents })} />
    <label className="field">Onde o dinheiro está<input value={draft.account} maxLength={60} onChange={(event) => setDraft({ ...draft, account: event.target.value })} /></label>
    <label className="field">Situação<select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as SettlementStatus })}>
      {Object.entries(settlementStatuses).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}
    </select></label>
    <label className="field">Data de liberação<input type="date" value={draft.releaseDate ?? ''} onChange={(event) => setDraft({ ...draft, releaseDate: event.target.value || undefined })} /></label>
    <p className="profit-settlement-net">Líquido: <strong className={net < 0 ? 'profit-negative' : ''}>{signedMoney(net)}</strong></p>
    {(error || issues[0]) && <p className="field-hint" role="alert">{error || issues[0]}</p>}
    <div className="form-actions-inline">
      <button type="submit" className="button button-primary" disabled={issues.length > 0}>Salvar repasse</button>
      <button type="button" className="button button-secondary" onClick={onClose}>Cancelar</button>
      {current && <button type="button" className="text-button" onClick={() => { settlementStore.remove(order.id); onClose() }}>Remover</button>}
    </div>
  </form>
}

// ---------------------------------------------------------------------------------------------------------------
// Abas da rentabilidade

function ProfitTabs() {
  const tabs = [['/rentabilidade', 'Margem', CircleDollarSign], ['/rentabilidade/recebimentos', 'Recebimentos', Banknote], ['/rentabilidade/simulador', 'Simulador de preço', Calculator]] as const
  return <nav className="section-tabs" aria-label="Rentabilidade">
    {tabs.map(([to, label, Icon]) => <NavLink key={to} to={to} end><Icon size={17} aria-hidden="true" />{label}</NavLink>)}
  </nav>
}

function ProfitHeading({ description }: { description: string }) {
  return <>
    <PageHeading title="Rentabilidade" description={description}
      action={<Link className="button button-secondary" to="/configuracoes/custos">Custos e taxas</Link>} />
    <ProfitTabs />
  </>
}

function PeriodFilter({ from, to, onChange }: { from: string; to: string; onChange: (changes: Record<string, string>) => void }) {
  const [reset, setReset] = useState(0)
  return <section className="panel" aria-label="Período">
    <div className="filters order-search">
      <DateField key={`from-${reset}`} label="Data inicial" value={from} onChange={(value) => onChange({ inicio: value })} />
      <DateField key={`to-${reset}`} label="Data final" value={to} onChange={(value) => onChange({ fim: value })} />
    </div>
    {(from || to) && <div className="filter-reset">
      {from && to && from > to && <span className="field-hint" role="alert">A data final deve ser igual ou posterior à inicial.</span>}
      <button className="text-button" type="button" onClick={() => { setReset((value) => value + 1); onChange({ inicio: '', fim: '' }) }}>Limpar período</button>
    </div>}
  </section>
}

function useReportParams() {
  const [params, setParams] = useSearchParams()
  const from = params.get('inicio') ?? ''
  const to = params.get('fim') ?? ''
  function filter(changes: Record<string, string>) {
    const next = new URLSearchParams(params)
    for (const [field, value] of Object.entries(changes)) {
      if (value) next.set(field, value)
      else next.delete(field)
    }
    setParams(next, { replace: true })
  }
  const inPeriod = (order: Order) => {
    const day = orderDay(order.date)
    return !(from && to && from > to) && (!from || day >= from) && (!to || day <= to)
  }
  return { params, from, to, filter, inPeriod }
}

// ---------------------------------------------------------------------------------------------------------------
// Relatório de margem

type Group = { key: string; label: string; orders: number; units: number; revenue: number; costs: number; margin: number; incomplete: boolean }

function addTo(map: Map<string, Group>, key: string, label: string, values: Partial<Omit<Group, 'key' | 'label'>>) {
  const group = map.get(key) ?? { key, label, orders: 0, units: 0, revenue: 0, costs: 0, margin: 0, incomplete: false }
  group.orders += values.orders ?? 0
  group.units += values.units ?? 0
  group.revenue += values.revenue ?? 0
  group.costs += values.costs ?? 0
  group.margin += values.margin ?? 0
  group.incomplete ||= Boolean(values.incomplete)
  map.set(key, group)
}

export function ProfitReport() {
  const { orders, profits, settings, unavailable, settingsUnavailable } = useProfits()
  const { params, from, to, filter, inPeriod } = useReportParams()
  const location = useLocation()
  const channel = params.get('canal') ?? ''
  const view = params.get('ver') === 'pedidos' ? 'pedidos' : 'produtos'

  const periodOrders = orders.filter((order) => countsForProfit(order) && inPeriod(order))
  const selected = periodOrders.filter((order) => !channel || profits.get(order.id)?.channel.id === channel)

  const byChannel = new Map<string, Group>()
  for (const order of periodOrders) {
    const profit = profits.get(order.id)!
    addTo(byChannel, profit.channel.id, profit.channel.name, { orders: 1, revenue: profit.revenue, costs: profit.costs, margin: profit.margin, incomplete: profit.incomplete })
  }
  const byProduct = new Map<string, Group>()
  let revenue = 0
  let margin = 0
  let incomplete = false
  for (const order of selected) {
    const profit = profits.get(order.id)!
    revenue += profit.revenue
    margin += profit.margin
    incomplete ||= profit.incomplete
    for (const item of profit.items) addTo(byProduct, item.sku, item.variant ? `${item.name} (${item.variant})` : item.name, {
      orders: 1, units: item.quantity, revenue: item.revenue, costs: item.revenue - item.margin, margin: item.margin, incomplete: item.productCost === undefined,
    })
  }
  const products = [...byProduct.values()].sort((a, b) => bpsOf(a.margin, a.revenue) - bpsOf(b.margin, b.revenue))
  const ranked = [...selected].sort((a, b) => profits.get(a.id)!.marginBps - profits.get(b.id)!.marginBps)
  const below = selected.filter((order) => profits.get(order.id)!.belowTarget).length

  return <>
    <ProfitHeading description="Quanto sobra de cada venda depois de produto, frete, taxas, comissões e impostos." />
    {unavailable && <OrderStorageNotice />}
    {settingsUnavailable && <Notice tone="error">As configurações de custos locais estão inválidas. Usando os valores padrão.</Notice>}
    <div className="stats profit-stats" aria-label="Resumo da rentabilidade">
      <Stat label="Valor das vendas" value={money(revenue)} icon={<Wallet size={18} />} tone="blue" />
      <Stat label="Margem de contribuição" value={signedMoney(margin)} icon={margin < 0 ? <TrendingDown size={18} /> : <TrendingUp size={18} />} tone={margin < 0 ? 'red' : 'green'} />
      <Stat label="Margem média" value={percentLabel(bpsOf(margin, revenue))} icon={<Percent size={18} />} tone={bpsOf(margin, revenue) < settings.targetMarginBps ? 'amber' : 'green'} />
      <Stat label={`Pedidos abaixo de ${percentLabel(settings.targetMarginBps)}`} value={below} icon={<Receipt size={18} />} tone={below ? 'amber' : 'green'} />
    </div>
    {incomplete && <Notice tone="info">Alguns produtos vendidos estão sem custo cadastrado. Para eles, a margem aparece maior do que a real.</Notice>}
    <p className="field-note">Considera pedidos pagos e não cancelados. Quando o canal informa o repasse, comissão, taxas e frete são os valores reais; nos demais, são estimados pelas taxas configuradas.</p>
    <PeriodFilter from={from} to={to} onChange={filter} />

    <section className="panel" aria-labelledby="profit-channels">
      <PanelHeading id="profit-channels" title="Por canal de venda" icon={<Store size={18} />} />
      {byChannel.size ? <GroupTable label="Canais" groups={[...byChannel.values()].sort((a, b) => b.revenue - a.revenue)} target={settings.targetMarginBps} showOrders
        selected={channel} onSelect={(key) => filter({ canal: key === channel ? '' : key })} /> : <EmptyState title="Nenhum pedido pago no período" />}
    </section>

    <FilterGroup label="Detalhar por" selected={view} onSelect={(value) => filter({ ver: value === 'pedidos' ? 'pedidos' : '' })}
      options={[{ value: 'produtos', label: 'Produtos', count: products.length }, { value: 'pedidos', label: 'Pedidos', count: selected.length }]} />
    {channel && <p className="field-note">Canal: <strong>{byChannel.get(channel)?.label ?? 'sem pedidos'}</strong> · <button className="text-button" type="button" onClick={() => filter({ canal: '' })}>Ver todos os canais</button></p>}
    <section className="panel" aria-label={view === 'produtos' ? 'Margem por produto' : 'Margem por pedido'}>
      {view === 'produtos'
        ? products.length ? <GroupTable label="Produtos" groups={products} target={settings.targetMarginBps} /> : <EmptyState title="Nenhum produto vendido no período" />
        : ranked.length ? <OrderProfitTable orders={ranked} profits={profits} returnTo={location.pathname + location.search} /> : <EmptyState title="Nenhum pedido pago no período" />}
      {view === 'produtos' && products.length > 0 && <p className="field-note profit-table-note">Ordenado da menor para a maior margem. Frete, taxas e imposto de cada pedido são rateados entre os itens pelo valor.</p>}
    </section>
  </>
}

function GroupTable({ label, groups, target, showOrders, selected, onSelect }: {
  label: string; groups: Group[]; target: number; showOrders?: boolean; selected?: string; onSelect?: (key: string) => void
}) {
  return <div className="table-wrap">
    <table className="record-table" aria-label={label}>
      <thead><tr>
        <th scope="col">{label === 'Canais' ? 'Canal' : 'Produto'}</th>
        <th scope="col">{showOrders ? 'Pedidos' : 'Unidades'}</th>
        <th scope="col">Valor das vendas</th><th scope="col">Custos</th><th scope="col">Margem</th><th scope="col">%</th>
      </tr></thead>
      <tbody>{groups.map((group) => {
        const bps = bpsOf(group.margin, group.revenue)
        return <tr key={group.key} className={selected === group.key ? 'is-selected' : undefined}>
          <th scope="row" className="record-primary">
            {onSelect ? <button className="text-button" type="button" aria-pressed={selected === group.key} onClick={() => onSelect(group.key)}>{group.label}</button> : group.label}
            {group.incomplete && <span className="record-meta">Sem custo cadastrado</span>}
          </th>
          <td data-label={showOrders ? 'Pedidos' : 'Unidades'}>{showOrders ? group.orders : group.units}</td>
          <td data-label="Valor das vendas">{money(group.revenue)}</td>
          <td data-label="Custos">{money(group.costs)}</td>
          <td data-label="Margem" className={`amount ${group.margin < 0 ? 'profit-negative' : ''}`}>{signedMoney(group.margin)}</td>
          <td data-label="%"><Badge tone={group.margin < 0 ? 'red' : bps < target ? 'amber' : 'green'}>{percentLabel(bps)}</Badge></td>
        </tr>
      })}</tbody>
    </table>
  </div>
}

function OrderProfitTable({ orders, profits, returnTo }: { orders: Order[]; profits: Map<string, OrderProfit>; returnTo: string }) {
  return <div className="table-wrap">
    <table className="record-table" aria-label="Pedidos">
      <thead><tr><th scope="col">Pedido</th><th scope="col">Canal</th><th scope="col">Valor da venda</th><th scope="col">Custos</th><th scope="col">Margem</th><th scope="col">%</th></tr></thead>
      <tbody>{orders.map((order) => {
        const profit = profits.get(order.id)!
        return <tr key={order.id}>
          <th scope="row" className="record-primary"><Link to={`/pedidos/${order.id}`} state={{ returnTo }}>#{order.id}</Link>
            <span className="record-meta">{order.customer}{profit.incomplete && ' · sem custo de produto'}</span></th>
          <td data-label="Canal">{profit.channel.name}</td>
          <td data-label="Valor da venda">{money(profit.revenue)}</td>
          <td data-label="Custos">{money(profit.costs)}</td>
          <td data-label="Margem" className={`amount ${profit.margin < 0 ? 'profit-negative' : ''}`}>{signedMoney(profit.margin)}</td>
          <td data-label="%"><Badge tone={marginTone(profit)}>{percentLabel(profit.marginBps)}</Badge></td>
        </tr>
      })}</tbody>
    </table>
  </div>
}

// ---------------------------------------------------------------------------------------------------------------
// Recebimentos: onde está o dinheiro de cada venda

const statusFilters = [['', 'Todos'], ['a_liberar', 'A liberar'], ['disponivel', 'Disponível'], ['transferido', 'Transferido']] as const

export function Receivables() {
  const { orders, profits, unavailable, settlementsUnavailable } = useProfits()
  const { can } = useAccess()
  const { params, from, to, filter, inPeriod } = useReportParams()
  const location = useLocation()
  const [error, setError] = useState('')
  const status = params.get('situacao') ?? ''
  const editable = can('financeiro', 'editar')
  const paid = orders.filter((order) => countsForProfit(order) && inPeriod(order))
  const matching = paid.filter((order) => !status || profits.get(order.id)!.payout.status === status)
    .sort((a, b) => (profits.get(a.id)!.payout.releaseDate ?? '').localeCompare(profits.get(b.id)!.payout.releaseDate ?? ''))

  const accounts = new Map<string, Record<SettlementStatus, number> & { estimated: number }>()
  for (const order of paid) {
    const { payout } = profits.get(order.id)!
    const totals = accounts.get(payout.account) ?? { a_liberar: 0, disponivel: 0, transferido: 0, estimated: 0 }
    totals[payout.status] += payout.cents
    if (payout.source === 'estimado') totals.estimated += payout.cents
    accounts.set(payout.account, totals)
  }
  const sum = (key: SettlementStatus) => [...accounts.values()].reduce((total, item) => total + item[key], 0)

  function change(orderId: string, next: SettlementStatus) {
    setError('')
    try { settlementStore.setStatus(orderId, next) } catch (cause) { setError(errorText(cause, 'Não foi possível atualizar o repasse.')) }
  }

  return <>
    <ProfitHeading description="Onde está o dinheiro de cada venda: a liberar, disponível na carteira de cada plataforma ou já transferido para o banco." />
    {unavailable && <OrderStorageNotice />}
    {settlementsUnavailable && <Notice tone="error">Os recebimentos locais estão indisponíveis. Exibindo os exemplos.</Notice>}
    {error && <Notice tone="error">{error}</Notice>}
    <div className="stats" aria-label="Resumo dos recebimentos">
      <Stat label="A liberar" value={money(sum('a_liberar'))} icon={<Clock size={18} />} tone="amber" />
      <Stat label="Disponível nas plataformas" value={money(sum('disponivel'))} icon={<Wallet size={18} />} tone="blue" />
      <Stat label="Transferido para o banco" value={money(sum('transferido'))} icon={<Landmark size={18} />} tone="green" />
    </div>
    <PeriodFilter from={from} to={to} onChange={filter} />

    <section className="panel" aria-labelledby="receivable-accounts">
      <PanelHeading id="receivable-accounts" title="Por conta ou carteira" icon={<Wallet size={18} />} />
      {accounts.size ? <div className="table-wrap"><table className="record-table" aria-label="Saldos por conta">
        <thead><tr><th scope="col">Conta</th><th scope="col">A liberar</th><th scope="col">Disponível</th><th scope="col">Transferido</th></tr></thead>
        <tbody>{[...accounts.entries()].map(([account, totals]) => <tr key={account}>
          <th scope="row" className="record-primary">{account}{totals.estimated > 0 && <span className="record-meta">{money(totals.estimated)} estimado (sem repasse informado)</span>}</th>
          <td data-label="A liberar">{money(totals.a_liberar)}</td><td data-label="Disponível">{money(totals.disponivel)}</td><td data-label="Transferido">{money(totals.transferido)}</td>
        </tr>)}</tbody>
      </table></div> : <EmptyState title="Nenhuma venda paga no período" />}
    </section>

    <FilterGroup label="Filtrar recebimentos por situação" selected={status} onSelect={(value) => filter({ situacao: value })}
      options={statusFilters.map(([value, label]) => ({ value, label, count: value ? paid.filter((order) => profits.get(order.id)!.payout.status === value).length : paid.length }))} />
    <section className="panel" aria-label="Recebimentos por pedido">
      {matching.length ? <div className="table-wrap"><table className="record-table" aria-label="Recebimentos">
        <thead><tr><th scope="col">Pedido</th><th scope="col">Conta</th><th scope="col">Venda</th><th scope="col">Líquido</th><th scope="col">Liberação</th><th scope="col">Situação</th></tr></thead>
        <tbody>{matching.map((order) => {
          const { payout, revenue, channel } = profits.get(order.id)!
          const manual = payout.source === 'confirmado' && payout.origin !== 'integracao'
          return <tr key={order.id}>
            <th scope="row" className="record-primary"><Link to={`/pedidos/${order.id}`} state={{ returnTo: location.pathname + location.search }}>#{order.id}</Link>
              <span className="record-meta">{channel.name}</span></th>
            <td data-label="Conta">{payout.account}</td>
            <td data-label="Venda">{money(revenue)}</td>
            <td data-label="Líquido" className="amount">{money(payout.cents)}{payout.source === 'estimado' && <span className="record-meta">estimado</span>}</td>
            <td data-label="Liberação">{dayText(payout.releaseDate)}</td>
            <td data-label="Situação">
              {payout.source === 'estimado' ? <Badge tone="neutral">Sem repasse</Badge> : <Badge tone={settlementStatuses[payout.status].tone}>{settlementStatuses[payout.status].label}</Badge>}
              {editable && manual && payout.status === 'a_liberar' && <button className="text-button profit-row-action" type="button" onClick={() => change(order.id, 'disponivel')}>Marcar disponível</button>}
              {editable && manual && payout.status === 'disponivel' && <button className="text-button profit-row-action" type="button" onClick={() => change(order.id, 'transferido')}>Marcar transferido</button>}
            </td>
          </tr>
        })}</tbody>
      </table></div> : <EmptyState title="Nenhum recebimento nesta situação" />}
      <p className="field-note profit-table-note">Sem repasse informado, o líquido é estimado pelas taxas configuradas e o prazo de liberação de cada canal. Informe o repasse no detalhe do pedido; com as integrações, os valores e a situação chegam de cada plataforma.</p>
    </section>
  </>
}

// ---------------------------------------------------------------------------------------------------------------
// Simulador de preço

export function PriceSimulatorPage() {
  const { products } = useCatalog()
  const [productId, setProductId] = useState('')
  const product = products.find((item) => item.id === productId)
  return <>
    <ProfitHeading description="Simule quanto sobra vendendo um produto em cada canal e qual o preço mínimo para a margem desejada." />
    <section className="panel form-panel">
      <div className="form-grid">
        <label className="field span-two">Produto (opcional)<select value={productId} onChange={(event) => setProductId(event.target.value)}>
          <option value="">Valores livres</option>
          {products.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
      </div>
    </section>
    <PriceSimulator key={productId} product={product} />
  </>
}

/** Custo de referência do produto: o do produto ou, com variações, o maior custo entre elas (cenário mais conservador). */
const referenceCost = (product?: Product) => product?.cost ?? Math.max(0, ...(product?.variants ?? []).map((variant) => variant.cost ?? 0))

export function PriceSimulator({ product }: { product?: Product }) {
  const { settings } = useCostSettings()
  const [price, setPrice] = useState(product?.price ?? 9990)
  const [cost, setCost] = useState(referenceCost(product))
  const [shipping, setShipping] = useState(0)
  const [method, setMethod] = useState<PaymentMethodId>('credit_card')
  const [target, setTarget] = useState(settings.targetMarginBps)
  const input = { price, cost, shippingCents: shipping, paymentMethod: method }
  return <section className="panel form-panel profit-simulator" aria-labelledby="simulator-title">
    <PanelHeading id="simulator-title" title="Simulador de preço por canal" icon={<Calculator size={20} />} />
    <div className="form-grid profit-simulator-inputs">
      <DecimalField label="Preço de venda (R$)" value={price} limit={moneyLimit} onChange={setPrice} />
      <DecimalField label="Custo do produto (R$)" value={cost} limit={moneyLimit} onChange={setCost} />
      <DecimalField label="Frete pago pela loja (R$)" value={shipping} limit={moneyLimit} onChange={setShipping} />
      <DecimalField label="Margem desejada (%)" value={target} limit={percentLimit} onChange={setTarget} />
      <label className="field">Pagamento na loja virtual<select value={method} onChange={(event) => setMethod(event.target.value as PaymentMethodId)}>
        <option value="credit_card">Cartão de crédito</option><option value="pix">Pix</option><option value="boleto">Boleto</option>
      </select></label>
    </div>
    {product && product.cost === undefined && <p className="field-hint profit-simulator-note">Produto sem custo cadastrado{product.variants?.length ? ' (usando o maior custo entre as variações)' : ''}. Informe o custo para simular.</p>}
    <div className="table-wrap">
      <table className="record-table" aria-label="Resultado por canal">
        <thead><tr><th scope="col">Canal</th><th scope="col">Comissão e taxas</th><th scope="col">Imposto</th><th scope="col">Você recebe</th><th scope="col">Sobra</th><th scope="col">%</th><th scope="col">Preço mínimo</th></tr></thead>
        <tbody>{settings.channels.map((channel) => {
          const result = simulatePrice(channel, settings, input)
          const minimum = minimumPrice(channel, settings, input, target)
          return <tr key={channel.id}>
            <th scope="row" className="record-primary">{channel.name}<span className="record-meta">{channel.ownCheckout ? `Pagamento por ${method === 'pix' ? 'Pix' : method === 'boleto' ? 'boleto' : 'cartão'}` : `Recebe em ${channel.account}`}</span></th>
            <td data-label="Comissão e taxas">{money(result.commission + result.payment)}</td>
            <td data-label="Imposto">{money(result.tax)}</td>
            <td data-label="Você recebe">{money(result.net)}</td>
            <td data-label="Sobra" className={`amount ${result.margin < 0 ? 'profit-negative' : ''}`}>{signedMoney(result.margin)}</td>
            <td data-label="%"><Badge tone={result.margin < 0 ? 'red' : result.marginBps < target ? 'amber' : 'green'}>{percentLabel(result.marginBps)}</Badge></td>
            <td data-label="Preço mínimo">{minimum === undefined ? 'Inviável' : money(minimum)}</td>
          </tr>
        })}</tbody>
      </table>
    </div>
    <p className="field-note profit-simulator-note">"Você recebe" é o que o canal libera depois de comissão, taxas e frete descontado. "Sobra" desconta ainda custo do produto, imposto ({percentLabel(settings.taxRateBps)}) e embalagem ({money(settings.packagingCents)}). Preço mínimo: menor preço para atingir {percentLabel(target)} de margem. Taxas em <Link className="detail-link" to="/configuracoes/custos">Custos e taxas</Link>.</p>
  </section>
}

// ---------------------------------------------------------------------------------------------------------------
// Configurações → Custos e taxas

const paymentNames = { pix: 'Pix', credit_card: 'Cartão de crédito', boleto: 'Boleto' } as const

export function CostSettingsPage() {
  const { can } = useAccess()
  const { settings: saved, unavailable } = useCostSettings()
  const [draft, setDraft] = useState<CostSettings>(saved)
  const [version, setVersion] = useState(0)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const editable = can('financeiro', 'editar')
  const issues = costSettingsIssues(draft)

  function update(changes: Partial<CostSettings>) {
    setNotice('')
    setDraft((current) => ({ ...current, ...changes }))
  }
  function updateChannel(id: string, changes: Partial<SalesChannel>) {
    update({ channels: draft.channels.map((channel) => channel.id === id ? { ...channel, ...changes } : channel) })
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice('')
    setError('')
    try {
      setDraft(costSettingsStore.save(draft))
      setNotice('Custos e taxas salvos neste navegador. A margem dos pedidos já foi recalculada.')
    } catch (cause) {
      setError(errorText(cause, 'Não foi possível salvar neste navegador.'))
    }
  }

  function restore() {
    setDraft(defaultCostSettings)
    setVersion((value) => value + 1)
    setNotice('Valores padrão carregados. Salve para aplicar.')
  }

  return <>
    <Link className="back-link" to="/configuracoes">Voltar às configurações</Link>
    <PageHeading title="Custos e taxas" description="Base para calcular a margem de contribuição de cada venda: impostos, taxas de pagamento, comissões dos canais e custos de envio." />
    {unavailable && <Notice tone="error">As configurações salvas estavam inválidas. Exibindo os valores padrão.</Notice>}
    {notice && <Notice>{notice}</Notice>}
    <form className="editor-form" onSubmit={submit} key={version}>
      <fieldset className="form-scope" disabled={!editable}>
        <section className="panel form-panel">
          <PanelHeading title="Imposto e meta" icon={<Percent size={20} />} />
          <div className="form-grid">
            <DecimalField label="Alíquota efetiva do imposto (%)" value={draft.taxRateBps} limit={percentLimit} onChange={(taxRateBps) => update({ taxRateBps })} />
            <DecimalField label="Margem mínima desejada (%)" value={draft.targetMarginBps} limit={percentLimit} onChange={(targetMarginBps) => update({ targetMarginBps })} />
            <p className="settings-field-help span-two">No Simples Nacional, use a alíquota efetiva da sua faixa de faturamento (peça à contabilidade). O imposto é aplicado sobre o valor de cada venda. Pedidos abaixo da margem mínima recebem alerta.</p>
          </div>
        </section>

        <section className="panel form-panel">
          <PanelHeading title="Taxas de pagamento da loja virtual" icon={<Wallet size={20} />} />
          <div className="form-grid profit-fee-grid">
            {(Object.keys(paymentNames) as (keyof typeof paymentNames)[]).map((id) => <fieldset key={id} className="profit-fee">
              <legend>{paymentNames[id]}</legend>
              <DecimalField label="Taxa (%)" value={draft.paymentFees[id].percentBps} limit={percentLimit}
                onChange={(percentBps) => update({ paymentFees: { ...draft.paymentFees, [id]: { ...draft.paymentFees[id], percentBps } } })} />
              <DecimalField label="Tarifa fixa (R$)" value={draft.paymentFees[id].fixedCents} limit={moneyLimit}
                onChange={(fixedCents) => update({ paymentFees: { ...draft.paymentFees, [id]: { ...draft.paymentFees[id], fixedCents } } })} />
            </fieldset>)}
            <p className="settings-field-help span-two">Taxas cobradas pelo intermediador de pagamento (gateway). Em vendas de marketplace, o pagamento é processado pela plataforma (ex.: Mercado Pago) e a taxa já está no repasse. Parcelamento sem juros pago pela loja pode ser somado à taxa do cartão.</p>
          </div>
        </section>

        <section className="panel form-panel">
          <PanelHeading title="Envio e embalagem" icon={<Truck size={20} />} />
          <div className="form-grid">
            <DecimalField label="Embalagem por pedido (R$)" value={draft.packagingCents} limit={moneyLimit} onChange={(packagingCents) => update({ packagingCents })} />
            <DecimalField label="Custo médio de envio (R$)" value={draft.averageShippingCents} limit={moneyLimit} onChange={(averageShippingCents) => update({ averageShippingCents })} />
            <p className="settings-field-help span-two">O frete usa o valor descontado no repasse do canal ou o valor da etiqueta informado na expedição. Sem eles, considera o frete cobrado do cliente ou, no frete grátis, o custo médio de envio.</p>
          </div>
        </section>

        <section className="panel form-panel">
          <PanelHeading title="Canais de venda" icon={<Store size={20} />}
            action={editable && draft.channels.length < channelLimit && <button type="button" className="button button-secondary" onClick={() => update({
              channels: [...draft.channels, { id: `canal-${Date.now().toString(36)}`, name: '', commissionBps: 0, fixedFeeCents: 0, fixedFeeBelowCents: 0, ownCheckout: false, account: '', releaseDays: 14, integration: 'manual' }],
            })}><Plus size={18} aria-hidden="true" /> Adicionar canal</button>} />
          <div className="profit-channels">
            {draft.channels.map((channel) => {
              const own = channel.id === ownStoreChannelId
              return <fieldset key={channel.id} className="profit-channel">
                <legend className="profit-channel-title">
                  <strong>{channel.name || 'Novo canal'}</strong>
                  <Badge tone={channel.integration === 'conectada' ? 'green' : 'neutral'}><PlugZap size={13} aria-hidden="true" /> {channel.integration === 'conectada' ? 'Integração conectada' : 'Integração a conectar'}</Badge>
                  {!own && editable && <button type="button" className="icon-button" aria-label={`Remover ${channel.name || 'canal'}`}
                    onClick={() => update({ channels: draft.channels.filter((item) => item.id !== channel.id) })}><Trash2 size={18} /></button>}
                </legend>
                <label className="field">Canal<input value={channel.name} maxLength={60} readOnly={own} required
                  onChange={(event) => updateChannel(channel.id, { name: event.target.value })} /></label>
                <label className="field">Onde o dinheiro fica<input value={channel.account} maxLength={60} required placeholder="Ex.: Mercado Pago"
                  onChange={(event) => updateChannel(channel.id, { account: event.target.value })} /></label>
                <label className="field">Liberação (dias)<input type="number" min="0" max="365" value={channel.releaseDays}
                  onChange={(event) => updateChannel(channel.id, { releaseDays: Math.min(365, Math.max(0, Math.round(Number(event.target.value) || 0))) })} /></label>
                {own ? <p className="profit-channel-own">Pagamento pelo gateway da loja: usa as taxas de pagamento acima.</p> : <>
                  <DecimalField label="Comissão (%)" value={channel.commissionBps} limit={percentLimit} onChange={(commissionBps) => updateChannel(channel.id, { commissionBps })} />
                  <DecimalField label="Tarifa por unidade (R$)" value={channel.fixedFeeCents} limit={moneyLimit} onChange={(fixedFeeCents) => updateChannel(channel.id, { fixedFeeCents })} />
                  <DecimalField label="Tarifa só abaixo de (R$)" value={channel.fixedFeeBelowCents} limit={moneyLimit} onChange={(fixedFeeBelowCents) => updateChannel(channel.id, { fixedFeeBelowCents })} />
                </>}
              </fieldset>
            })}
            <p className="settings-field-help">Valores de exemplo para estimar enquanto não há integração. No Mercado Livre, a comissão varia de 10% a 14% no Clássico e de 15% a 19% no Premium conforme a categoria, e produtos abaixo de R$ 79 têm um custo adicional por unidade que depende do peso e do tamanho. Confira a tabela vigente de cada canal. "Tarifa só abaixo de" com 0 cobra a tarifa em todas as unidades. Com a integração de cada plataforma, comissão, tarifas, frete e repasse de cada venda passam a vir da própria plataforma.</p>
          </div>
        </section>
      </fieldset>
      {issues.length > 0 && <Notice tone="error">{issues[0]}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      {editable && <div className="form-actions">
        <button className="button button-secondary" type="button" onClick={restore}>Restaurar padrões</button>
        <button className="button button-primary" type="submit" disabled={issues.length > 0}>Salvar</button>
      </div>}
    </form>
  </>
}

