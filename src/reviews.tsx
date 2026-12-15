import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAccess } from './access'
import { Badge, EmptyState, FilterGroup, Notice, PageHeading, SearchField, searchKey } from './ui'

type Status = 'pendente' | 'aprovada' | 'oculta'
interface Review { id: string; product: string; productId: string; customer: string; rating: number; text: string; date: string; status: Status }
const labels = { pendente: { label: 'Pendente', tone: 'amber' }, aprovada: { label: 'Aprovada', tone: 'green' }, oculta: { label: 'Oculta', tone: 'neutral' } } as const
const samples: Review[] = [
  { id: '1', product: 'Suporte Duo para controles', productId: 'p01', customer: 'Ana Lima', rating: 5, text: 'Organizou bem meus controles e ficou ótimo na mesa.', date: '2026-12-01', status: 'pendente' },
  { id: '2', product: 'Hub USB-C Compacto', productId: 'p02', customer: 'Lucas Rocha', rating: 4, text: 'Prático para conectar os acessórios do computador.', date: '2026-11-29', status: 'aprovada' },
  { id: '3', product: 'Organizador modular de cabos', productId: 'p03', customer: 'Marina Alves', rating: 3, text: 'Cumpre sua função e ajudou na organização.', date: '2026-11-27', status: 'oculta' },
]
const key = 'rarissimo-shop:reviews:v1'
function read(): Review[] {
  const raw = localStorage.getItem(key)
  if (!raw) return samples
  const data: unknown = JSON.parse(raw)
  if (!Array.isArray(data) || !data.every((item) => item && typeof item === 'object'
    && ['id', 'product', 'productId', 'customer', 'text', 'date'].every((field) => typeof item[field] === 'string')
    && Number.isInteger(item.rating) && item.rating >= 1 && item.rating <= 5 && Object.hasOwn(labels, item.status))) throw new Error('Avaliações indisponíveis.')
  return data
}
function useReviews() {
  const [reviews, setReviews] = useState<Review[] | null>(() => { try { return read() } catch { return null } })
  useEffect(() => {
    const update = (event: StorageEvent) => { if (event.key === key || event.key === null) { try { setReviews(read()) } catch { setReviews(null) } } }
    window.addEventListener('storage', update)
    return () => window.removeEventListener('storage', update)
  }, [])
  function change(id: string, status: Status) {
    try {
      const current = read()
      if (!current.some((review) => review.id === id)) throw new Error()
      const next = current.map((review) => review.id === id ? { ...review, status } : review)
      localStorage.setItem(key, JSON.stringify(next))
      setReviews(next)
      return true
    } catch { return false }
  }
  return { reviews, change }
}
export function ReviewList() {
  const { reviews } = useReviews()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const rows = reviews?.filter((review) => (!status || review.status === status) && searchKey(`${review.customer} ${review.product} ${review.text}`).includes(searchKey(query)))
  return <>
    <PageHeading title="Avaliações de produtos" description="Consulte os comentários e modere o que aparece na loja." />
    {!rows ? <Notice tone="error">Não foi possível carregar as avaliações neste navegador.</Notice> : <>
      <FilterGroup label="Filtrar avaliações por situação" selected={status} options={[{ value: '', label: 'Todas' }, ...Object.entries(labels).map(([value, item]) => ({ value, label: item.label }))]} onSelect={setStatus} />
      <section className="panel">
        <div className="filters"><SearchField caption="Buscar" label="Buscar por produto, cliente ou comentário" value={query} onChange={setQuery} /></div>
        {rows.length ? <div className="table-wrap"><table className="record-table" aria-label="Avaliações">
          <thead><tr><th>Produto</th><th>Cliente</th><th>Nota</th><th>Data</th><th>Situação</th></tr></thead>
          <tbody>{rows.map((review) => <tr key={review.id}>
            <th scope="row" className="record-primary"><Link to={`/avaliacoes/${review.id}`}>{review.product}</Link></th>
            <td data-label="Cliente">{review.customer}</td><td data-label="Nota">{review.rating} / 5</td>
            <td data-label="Data">{review.date.split('-').reverse().join('/')}</td><td data-label="Situação"><Badge tone={labels[review.status].tone}>{labels[review.status].label}</Badge></td>
          </tr>)}</tbody>
        </table></div> : <EmptyState title="Nenhuma avaliação encontrada" description="Ajuste a busca ou o filtro." />}
      </section>
    </>}
  </>
}
export function ReviewDetail() {
  const { id } = useParams()
  const { reviews, change } = useReviews()
  const { can } = useAccess()
  const [error, setError] = useState(false)
  const review = reviews?.find((item) => item.id === id)
  return <>
    <Link className="back-link" to="/avaliacoes">Voltar às avaliações</Link>
    {!review ? <Notice tone="error">{reviews ? 'Avaliação não encontrada.' : 'Não foi possível carregar as avaliações.'}</Notice> : <>
      <PageHeading title="Detalhes da avaliação" description={review.product} action={<Badge tone={labels[review.status].tone}>{labels[review.status].label}</Badge>} />
      <section className="panel"><div className="detail-body settings-stack">
        <div><strong>{review.customer}</strong><p>{review.date.split('-').reverse().join('/')} · {review.rating} de 5 estrelas</p></div>
        <p>{review.text}</p>
        <Link className="text-button" to={`/produtos/${review.productId}/editar`}>Ver produto no painel</Link>
        {error && <Notice tone="error">Não foi possível salvar a moderação neste navegador.</Notice>}
        {can('avaliacoes', 'editar') && <div className="theme-card-actions">
          {review.status !== 'aprovada' && <button className="button button-primary" type="button" onClick={() => setError(!change(review.id, 'aprovada'))}>Aprovar</button>}
          {review.status !== 'oculta' && <button className="button button-secondary" type="button" onClick={() => setError(!change(review.id, 'oculta'))}>Ocultar</button>}
          {review.status !== 'pendente' && <button className="button button-secondary" type="button" onClick={() => setError(!change(review.id, 'pendente'))}>Marcar como pendente</button>}
        </div>}
      </div></section>
    </>}
  </>
}
