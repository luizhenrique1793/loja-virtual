import { ArrowDown, ArrowUp, CodeXml, LayoutTemplate } from 'lucide-react'
import { useState } from 'react'
import { useCategories } from './category-store'
import { useCatalog } from './products'
import { homeBlockNames, homeLimits, type HomeBlock, type ThemeHome } from './theme-home'
import { PanelHeading } from './ui'

const htmlExample = '<h2>Uma seleção para o seu espaço</h2>\n<p>Encontre acessórios para montar seu ambiente.</p>\n<p><a href="#loja-produtos">Ver produtos</a></p>'

export function ThemeHomeEditor({ home, onChange }: { home: ThemeHome; onChange: (home: ThemeHome) => void }) {
  const [expanded, setExpanded] = useState<HomeBlock | null>('banner')
  const { products } = useCatalog()
  const categories = useCategories() ?? []
  const choices = [...new Set([
    ...products.filter((product) => product.status === 'ativo').map((product) => product.id),
    ...home.featured.productIds,
  ])]

  function move(index: number, offset: number) {
    const blocks = [...home.blocks]
    const [block] = blocks.splice(index, 1)
    blocks.splice(index + offset, 0, block)
    onChange({ ...home, blocks })
  }

  function updateBanner(field: keyof ThemeHome['banner'], value: string) {
    onChange({ ...home, banner: { ...home.banner, [field]: value } })
  }

  return <section className="panel" aria-labelledby="theme-home">
    <PanelHeading id="theme-home" icon={<LayoutTemplate size={18} />} title="Página inicial" />
    <div className="detail-body theme-home-editor">
      <p className="settings-field-help">Organize os blocos da vitrine. A busca e o catálogo completo ficam disponíveis ao final da página.</p>
      <ol className="theme-blocks">
        {home.blocks.map(({ type, visible }, index) => <li key={type}>
          <div className="theme-block-header">
            <button className="theme-block-title" type="button" aria-expanded={expanded === type} aria-controls={`theme-block-${type}`}
              onClick={() => setExpanded(expanded === type ? null : type)}>
              {type === 'html' && <CodeXml size={17} aria-hidden="true" />}
              {type === 'html' ? 'Editar HTML' : homeBlockNames[type]}
            </button>
            <div className="theme-block-controls">
              <label className="theme-check">
                <input type="checkbox" checked={visible} aria-label={`Exibir ${homeBlockNames[type]}`}
                  onChange={({ target }) => onChange({ ...home, blocks: home.blocks.map((block) => block.type === type ? { ...block, visible: target.checked } : block) })} />
                Exibir
              </label>
              <button className="icon-button" type="button" disabled={index === 0} aria-label={`Subir ${homeBlockNames[type]}`} onClick={() => move(index, -1)}>
                <ArrowUp size={17} aria-hidden="true" />
              </button>
              <button className="icon-button" type="button" disabled={index === home.blocks.length - 1} aria-label={`Descer ${homeBlockNames[type]}`} onClick={() => move(index, 1)}>
                <ArrowDown size={17} aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className="theme-block-body" id={`theme-block-${type}`} hidden={expanded !== type}>
            {type === 'banner' && <div className="form-grid">
              <label className="field span-two">Título do banner
                <textarea rows={2} maxLength={homeLimits.title} value={home.banner.title} onChange={(event) => updateBanner('title', event.target.value)} />
              </label>
              <label className="field span-two">Texto do banner
                <textarea rows={2} maxLength={homeLimits.description} value={home.banner.description} onChange={(event) => updateBanner('description', event.target.value)} />
              </label>
              <label className="field">Rótulo do botão
                <input maxLength={homeLimits.action} value={home.banner.action} onChange={(event) => updateBanner('action', event.target.value)} />
              </label>
              <label className="field">Endereço da imagem
                <input inputMode="url" maxLength={homeLimits.image} placeholder="https://…" value={home.banner.image} onChange={(event) => updateBanner('image', event.target.value)} />
                <small className="settings-field-help">O campo vazio usa a imagem do tema padrão.</small>
              </label>
              {(home.additionalBanners ?? []).map((banner, index) => <div className="span-two form-grid" key={index}>
                <strong className="span-two">Banner adicional {index + 1}</strong>
                {([['title', 'Título'], ['description', 'Texto'], ['action', 'Rótulo do botão'], ['image', 'URL da imagem HTTPS']] as const).map(([field, label]) => <label className="field" key={field}>{label}
                  <input value={banner[field]} maxLength={homeLimits[field]} onChange={({ target }) => onChange({ ...home, additionalBanners: (home.additionalBanners ?? []).map((item, i) => i === index ? { ...item, [field]: target.value } : item) })} />
                </label>)}
                <button type="button" className="text-button" onClick={() => onChange({ ...home, additionalBanners: (home.additionalBanners ?? []).filter((_, i) => i !== index) })}>Remover banner {index + 1}</button>
              </div>)}
              <div className="span-two"><button type="button" className="button button-secondary" disabled={(home.additionalBanners ?? []).length >= 5} onClick={() => onChange({ ...home, additionalBanners: [...(home.additionalBanners ?? []), { title: '', description: '', action: '', image: '' }] })}>Adicionar banner</button></div>
              <p className="settings-field-help span-two">Os banners aparecem em sequência na página inicial. É possível adicionar até cinco.</p>
            </div>}
            {type === 'categories' && <fieldset className="theme-options">
              <legend>Categorias exibidas</legend>
              {categories.map((category) => <label className="theme-check" key={category.id}>
                <input type="checkbox" checked={home.categories.includes(category.id)} onChange={({ target }) => {
                  const selected = target.checked ? [...home.categories, category.id] : home.categories.filter((value) => value !== category.id)
                  onChange({ ...home, categories: selected })
                }} /> {category.name}
              </label>)}
            </fieldset>}
            {type === 'featured' && <>
              <label className="field">Título da seção
                <input maxLength={homeLimits.title} value={home.featured.title}
                  onChange={({ target }) => onChange({ ...home, featured: { ...home.featured, title: target.value } })} />
              </label>
              <fieldset className="theme-options">
                <legend>Produtos selecionados ({home.featured.productIds.length}/{homeLimits.featured})</legend>
                <p className="settings-field-help">A vitrine exibe os produtos ativos na ordem em que foram selecionados.</p>
                {choices.length ? choices.map((id) => {
                  const product = products.find((item) => item.id === id)
                  const selected = home.featured.productIds.includes(id)
                  return <label className="theme-check" key={id}>
                    <input type="checkbox" checked={selected} disabled={!selected && home.featured.productIds.length >= homeLimits.featured}
                      onChange={({ target }) => onChange({
                        ...home, featured: { ...home.featured, productIds: target.checked ? [...home.featured.productIds, id] : home.featured.productIds.filter((value) => value !== id) },
                      })} />
                    <span>{product?.name ?? 'Produto removido'}{product?.status !== 'ativo' && ' · Indisponível na vitrine'}</span>
                  </label>
                }) : <p className="settings-field-help">Cadastre um produto ativo no painel para adicioná-lo aos destaques.</p>}
              </fieldset>
            </>}
            {type === 'html' && <>
              <p className="settings-field-help" id="theme-html-help">Componha uma seção com títulos, texto, listas, imagens e links HTTPS. O bloco usa os estilos do tema.</p>
              {!home.html && <button type="button" className="text-button" onClick={() => onChange({ ...home, html: htmlExample })}>Inserir exemplo</button>}
              <label className="field">Código HTML
                <textarea className="theme-html-code" rows={9} spellCheck={false} maxLength={homeLimits.html} aria-describedby="theme-html-help" value={home.html}
                  onChange={({ target }) => onChange({ ...home, html: target.value })} />
              </label>
              <p className="settings-field-help">Use os elementos section, div, h2–h4, p, span, strong, em, small, ul, ol, li, blockquote, br, hr, a e img.</p>
            </>}
          </div>
        </li>)}
      </ol>
    </div>
  </section>
}
