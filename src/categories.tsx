import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, Plus } from 'lucide-react'
import { readCategories, saveCategories, useCategories, type Category } from './category-store'
import { useCatalog } from './products'
import { Badge, EmptyState, Notice, PageHeading, PanelHeading, SearchField, searchKey } from './ui'

const path = '/produtos/categorias'

export function CategoryList() {
  const categories = useCategories()
  const { products } = useCatalog()
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const rows = categories?.filter((item) => searchKey(item.name).includes(searchKey(query)))
  function move(id: string, offset: number) {
    try {
      const current = readCategories()
      const index = current.findIndex((item) => item.id === id)
      if (index < 0 || index + offset < 0 || index + offset >= current.length) return
      const [entry] = current.splice(index, 1)
      current.splice(index + offset, 0, entry)
      saveCategories(current)
    } catch { setError('Não foi possível atualizar a ordem das categorias.') }
  }
  return <>
    <PageHeading title="Categorias" description="Organize o catálogo e escolha quais categorias aparecem na loja."
      action={<Link className="button button-primary" to={path + '/nova'}><Plus size={17} /> Nova categoria</Link>} />
    {error && <Notice tone="error">{error}</Notice>}
    {!rows ? <Notice tone="error">Não foi possível carregar as categorias.</Notice> : <section className="panel">
      <div className="filters"><SearchField caption="Buscar" label="Buscar categoria por nome" value={query} onChange={setQuery} /></div>
      {rows.length ? <div className="table-wrap"><table className="record-table" aria-label="Categorias">
        <thead><tr><th>Categoria</th><th>Produtos</th><th>Situação</th><th>Ordem</th></tr></thead>
        <tbody>{rows.map((category) => {
          const position = categories!.findIndex((entry) => entry.id === category.id)
          return <tr key={category.id}><th scope="row" className="record-primary"><Link to={`${path}/${encodeURIComponent(category.id)}`}>{category.name}</Link></th>
            <td data-label="Produtos">{products.filter((product) => product.category === category.id).length}</td>
            <td data-label="Situação"><Badge tone={category.active ? 'green' : 'neutral'}>{category.active ? 'Ativa' : 'Inativa'}</Badge></td>
            <td data-label="Ordem"><button type="button" className="icon-button" disabled={position === 0} aria-label={`Subir ${category.name}`} onClick={() => move(category.id, -1)}><ArrowUp size={16} /></button>{' '}
              <button type="button" className="icon-button" disabled={position === categories!.length - 1} aria-label={`Descer ${category.name}`} onClick={() => move(category.id, 1)}><ArrowDown size={16} /></button></td></tr>
        })}</tbody>
      </table></div> : <EmptyState title="Nenhuma categoria encontrada" description="Ajuste a busca ou cadastre uma categoria." />}
    </section>}
  </>
}

export function CategoryEditor() {
  const { id } = useParams()
  const items = useCategories()
  const item = id ? items?.find((entry) => entry.id === id) : { id: '', name: '', active: true }
  if (!item) return <><Link className="back-link" to={path}>Voltar às categorias</Link><Notice tone="error">Categoria indisponível.</Notice></>
  return <CategoryForm key={id ?? 'new'} initial={item} />
}

function CategoryForm({ initial }: { initial: Category }) {
  const [name, setName] = useState(initial.name)
  const [active, setActive] = useState(initial.active)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  function save(event: FormEvent) {
    event.preventDefault()
    try {
      const current = readCategories()
      const trimmed = name.trim()
      if (!trimmed) throw new Error('Informe o nome da categoria.')
      if (current.some((item) => item.id !== initial.id && searchKey(item.name) === searchKey(trimmed))) throw new Error('Já existe uma categoria com esse nome.')
      if (initial.id && !current.some((item) => item.id === initial.id)) throw new Error('A categoria não está mais disponível.')
      const item = { id: initial.id || crypto.randomUUID(), name: trimmed, active }
      saveCategories(initial.id ? current.map((entry) => entry.id === item.id ? item : entry) : [...current, item])
      navigate(path)
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível salvar a categoria.') }
  }
  return <>
    <Link className="back-link" to={path}>Voltar às categorias</Link>
    <PageHeading title={initial.id ? 'Editar categoria' : 'Nova categoria'} />
    <form className="editor-form" onSubmit={save}>
      <section className="panel"><PanelHeading title="Dados da categoria" /><div className="form-grid">
        <label className="field span-two">Nome<input required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label className="theme-check span-two"><input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} /> Exibir categoria na loja</label>
      </div></section>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="form-actions"><Link className="button button-secondary" to={path}>Cancelar</Link><button className="button button-primary">Salvar categoria</button></div>
    </form>
  </>
}
