import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useCategories } from './category-store'
import { useCatalog } from './products'
import { Badge, EmptyState, Notice, PageHeading, PanelHeading, SearchField, searchKey } from './ui'

export interface Attribute { id: string; name: string; options: string[]; categories: string[]; visible: boolean }
export interface Brand { id: string; name: string; active: boolean }
type Kind = 'brands' | 'attributes'
const keys = { brands: 'rarissimo-shop:brands:v1', attributes: 'rarissimo-shop:attributes:v1' }
const paths = { brands: '/produtos/marcas', attributes: '/produtos/caracteristicas' }
const initial = { brands: [{ id: 'Linha Demo', name: 'Linha Demo', active: true }] as Brand[], attributes: [] as Attribute[] }
function read(kind: 'brands'): Brand[]
function read(kind: 'attributes'): Attribute[]
function read(kind: Kind): Brand[] | Attribute[] {
  const raw = localStorage.getItem(keys[kind])
  if (!raw) return initial[kind]
  const data: unknown = JSON.parse(raw)
  if (!Array.isArray(data) || !data.every((item) => item && typeof item.id === 'string' && typeof item.name === 'string'
    && (kind === 'brands' ? typeof item.active === 'boolean' : typeof item.visible === 'boolean'
      && Array.isArray(item.options) && item.options.every((value: unknown) => typeof value === 'string')
      && Array.isArray(item.categories) && item.categories.every((value: unknown) => typeof value === 'string')))) throw new Error('Dados indisponíveis.')
  return data
}
function useRecords<T>(kind: Kind): T[] | null {
  const [items, setItems] = useState<T[] | null>(() => { try { return read(kind as 'brands') as T[] } catch { return null } })
  useEffect(() => {
    const refresh = () => { try { setItems(read(kind as 'brands') as T[]) } catch { setItems(null) } }
    const sync = (event: StorageEvent) => { if (event.key === keys[kind] || event.key === null) refresh() }
    window.addEventListener(keys[kind], refresh)
    window.addEventListener('storage', sync)
    return () => { window.removeEventListener(keys[kind], refresh); window.removeEventListener('storage', sync) }
  }, [kind])
  return items
}
export const useBrands = () => useRecords<Brand>('brands')
export const useAttributes = () => useRecords<Attribute>('attributes')
function write(kind: Kind, value: Brand[] | Attribute[]) {
  localStorage.setItem(keys[kind], JSON.stringify(value))
  window.dispatchEvent(new Event(keys[kind]))
}

export function AttributeList({ kind }: { kind: Kind }) {
  const data = useRecords<Brand | Attribute>(kind)
  const [query, setQuery] = useState('')
  const rows = data?.filter((item) => searchKey(item.name).includes(searchKey(query)))
  const title = kind === 'brands' ? 'Marcas' : 'Características'
  return <>
    <PageHeading title={title} description={kind === 'brands' ? 'Organize as marcas disponíveis no catálogo.' : 'Defina opções e associe características às categorias.'}
      action={<Link className="button button-primary" to={paths[kind] + '/nova'}><Plus size={17} /> {kind === 'brands' ? 'Nova marca' : 'Nova característica'}</Link>} />
    {!rows ? <Notice tone="error">Não foi possível carregar os dados neste navegador.</Notice> : <section className="panel">
      <div className="filters"><SearchField caption="Buscar" label={`Buscar em ${title.toLowerCase()}`} value={query} onChange={setQuery} /></div>
      {rows.length ? <div className="table-wrap"><table className="record-table" aria-label={title}><thead><tr><th>Nome</th><th>{kind === 'brands' ? 'Situação' : 'Opções'}</th><th>{kind === 'attributes' ? 'Exibição' : 'Produtos'}</th></tr></thead>
        <tbody>{rows.map((item) => <tr key={item.id}><th scope="row" className="record-primary"><Link to={`${paths[kind]}/${encodeURIComponent(item.id)}`}>{item.name}</Link></th>
          {'options' in item ? <><td data-label="Opções">{item.options.join(', ') || 'Sem opções'}</td><td data-label="Exibição"><Badge tone={item.visible ? 'green' : 'neutral'}>{item.visible ? 'Visível' : 'Oculta'}</Badge></td></>
            : <><td data-label="Situação"><Badge tone={item.active ? 'green' : 'neutral'}>{item.active ? 'Ativa' : 'Inativa'}</Badge></td><td data-label="Produtos">—</td></>}
        </tr>)}</tbody></table></div> : <EmptyState title="Nenhum resultado encontrado" />}
    </section>}
  </>
}

export function AttributeEditor({ kind }: { kind: Kind }) {
  const { id } = useParams()
  const items = useRecords<Brand | Attribute>(kind)
  const item = id ? items?.find((entry) => entry.id === id) : kind === 'brands'
    ? { id: '', name: '', active: true } : { id: '', name: '', options: [], categories: [], visible: true }
  if (!item || !items) return <Notice tone="error">Registro indisponível.</Notice>
  return <AttributeForm key={id ?? 'new'} kind={kind} initial={item} />
}
function AttributeForm({ kind, initial: item }: { kind: Kind; initial: Brand | Attribute }) {
  const [name, setName] = useState(item.name)
  const [enabled, setEnabled] = useState('active' in item ? item.active : item.visible)
  const [options, setOptions] = useState('options' in item ? item.options.join('\n') : '')
  const [selected, setSelected] = useState('categories' in item ? item.categories : [])
  const [error, setError] = useState('')
  const categories = useCategories()
  const { products } = useCatalog()
  const navigate = useNavigate()
  const title = kind === 'brands' ? 'marca' : 'característica'
  function save(event: FormEvent) {
    event.preventDefault()
    try {
      const clean = name.trim()
      const current = read(kind as 'brands') as (Brand | Attribute)[]
      if (!clean || current.some((entry) => entry.id !== item.id && searchKey(entry.name) === searchKey(clean))) throw new Error('Informe um nome único.')
      if (kind === 'brands' && clean !== item.name && products.some((product) => product.brand === item.name)) {
        throw new Error('Esta marca está vinculada a produtos. Altere a marca nos produtos antes de renomeá-la.')
      }
      const values = options.split('\n').map((value) => value.trim()).filter(Boolean)
      if (kind === 'attributes' && new Set(values.map(searchKey)).size !== values.length) throw new Error('Cada opção deve ser única.')
      if (item.id && !current.some((entry) => entry.id === item.id)) throw new Error('Registro indisponível.')
      const id = item.id || crypto.randomUUID()
      const next = kind === 'brands' ? { id, name: clean, active: enabled } : { id, name: clean, visible: enabled, options: values, categories: selected }
      write(kind, (item.id ? current.map((entry) => entry.id === item.id ? next : entry) : [...current, next]) as Brand[] | Attribute[])
      navigate(paths[kind])
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível salvar.') }
  }
  return <>
    <Link className="back-link" to={paths[kind]}>Voltar</Link>
    <PageHeading title={`${item.id ? 'Editar' : 'Nova'} ${title}`} />
    <form className="editor-form" onSubmit={save}>
      <section className="panel"><PanelHeading title="Dados principais" /><div className="form-grid">
        <label className="field span-two">Nome<input required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} /></label>
        {kind === 'attributes' && <>
          <label className="field span-two">Opções<textarea rows={5} value={options} onChange={(event) => setOptions(event.target.value)} placeholder="Uma opção por linha" /><small className="settings-field-help">Informe uma opção por linha.</small></label>
          <fieldset className="theme-options span-two"><legend>Categorias associadas</legend>
            {categories?.map((category) => <label key={category.id} className="theme-check"><input type="checkbox" checked={selected.includes(category.id)}
              onChange={(event) => setSelected(event.target.checked ? [...selected, category.id] : selected.filter((id) => id !== category.id))} />{category.name}</label>)}
          </fieldset>
        </>}
        <label className="theme-check span-two"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />{kind === 'brands' ? 'Marca ativa' : 'Exibir na vitrine'}</label>
      </div></section>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="form-actions"><Link className="button button-secondary" to={paths[kind]}>Cancelar</Link><button className="button button-primary" type="submit">Salvar</button></div>
    </form>
  </>
}
