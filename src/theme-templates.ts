export const templatePages = ['home', 'category', 'product'] as const
export type TemplatePage = (typeof templatePages)[number]
export type ThemeTemplates = Partial<Record<TemplatePage, string>>

export const templateLimit = 8000

export const templateDefinitions = {
  home: {
    label: 'Página inicial',
    source: '{{blocos}}\n{{catalogo}}',
    required: ['catalogo'],
    blocks: { blocos: 'Blocos do editor visual da home', catalogo: 'Busca e catálogo completo' },
    text: { loja: 'Nome da loja' },
  },
  category: {
    label: 'Categoria',
    source: '<header class="destaque">\n  <p>Catálogo</p>\n  <h1>{{categoria}}</h1>\n</header>\n{{categorias}}\n{{produtos}}',
    required: ['produtos'],
    blocks: { produtos: 'Busca e produtos da categoria', categorias: 'Links para outras categorias' },
    text: { loja: 'Nome da loja', categoria: 'Nome da categoria', total: 'Total de produtos encontrados' },
  },
  product: {
    label: 'Produto',
    source: '<article class="colunas">\n  {{imagem}}\n  <div class="painel">\n    <p>{{categoria}}</p>\n    <h1>{{nome}}</h1>\n    <small>{{identificacao}}</small>\n    <strong class="preco">{{preco}}</strong>\n    {{descricao}}\n    {{comprar}}\n  </div>\n</article>',
    required: ['comprar', 'nome', 'preco'],
    blocks: { imagem: 'Imagem do catálogo', descricao: 'Descrição do produto', comprar: 'Controles de compra e sacola' },
    text: {
      loja: 'Nome da loja', nome: 'Nome do produto', preco: 'Preço formatado',
      categoria: 'Categoria do produto', identificacao: 'SKU e marca', sku: 'SKU', marca: 'Marca',
    },
  },
}

export const templateClasses: Record<string, string> = {
  colunas: 'storefront-detail-grid',
  painel: 'checkout-panel storefront-detail-info',
  pilha: 'storefront-template-stack',
  destaque: 'storefront-template-hero',
  preco: 'storefront-price',
}

export function templateSource(page: TemplatePage, templates?: ThemeTemplates) {
  return templates?.[page] ?? templateDefinitions[page].source
}

export function isThemeTemplates(value: unknown): value is ThemeTemplates {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.entries(value).every(([page, source]) => templatePages.some((type) => type === page)
      && typeof source === 'string' && source.trim().length > 0 && source.length <= templateLimit)
}
