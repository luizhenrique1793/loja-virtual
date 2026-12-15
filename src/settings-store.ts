export interface InstitutionalPage {
  id: string
  title: string
  slug: string
  content: string
  status: 'rascunho' | 'ativa'
}

const pagesKey = 'rarissimo-shop:settings:pages:v1'
const samplePages: InstitutionalPage[] = [
  { id: 'empresa', title: 'Sobre a loja', slug: 'sobre-a-loja', content: 'Conheça a Raríssimo Shop e nossa seleção de acessórios para o dia a dia.', status: 'ativa' },
  { id: 'como-comprar', title: 'Como comprar', slug: 'como-comprar', content: 'Escolha os produtos, adicione ao carrinho e confira seu pedido antes de concluir a compra.', status: 'ativa' },
  { id: 'trocas', title: 'Trocas e devoluções', slug: 'trocas-e-devolucoes', content: '', status: 'rascunho' },
]

function read(key: string, fallback: unknown): unknown {
  const raw = localStorage.getItem(key)
  return raw === null ? fallback : JSON.parse(raw)
}

function isPage(value: unknown): value is InstitutionalPage {
  return Boolean(value && typeof value === 'object'
    && 'id' in value && typeof value.id === 'string'
    && 'title' in value && typeof value.title === 'string'
    && 'slug' in value && typeof value.slug === 'string'
    && 'content' in value && typeof value.content === 'string'
    && 'status' in value && (value.status === 'ativa' || value.status === 'rascunho'))
}

function readPages(): InstitutionalPage[] {
  const pages = read(pagesKey, samplePages)
  if (!Array.isArray(pages) || !pages.every(isPage)) throw new Error('Dados locais de páginas inválidos.')
  return pages
}

// Adaptador local. A futura API deverá validar e publicar as configurações da loja.
export const settingsStore = {
  readPages,
  savePage(draft: Omit<InstitutionalPage, 'id'>, id?: string) {
    if (!draft.title) throw new Error('Informe o título da página.')
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(draft.slug)) throw new Error('Informe um endereço com letras minúsculas, números ou hífens entre palavras.')
    if (draft.status === 'ativa' && !draft.content) throw new Error('Preencha o conteúdo antes de marcar a página como ativa.')

    const pages = readPages()
    if (id && !pages.some((page) => page.id === id)) throw new Error('Página não encontrada.')
    if (pages.some((page) => page.slug === draft.slug && page.id !== id)) throw new Error('Já existe uma página com esse endereço.')
    const updated = { ...draft, id: id ?? crypto.randomUUID() }
    const next = id ? pages.map((page) => page.id === id ? updated : page) : [...pages, updated]
    localStorage.setItem(pagesKey, JSON.stringify(next))
  },
}
