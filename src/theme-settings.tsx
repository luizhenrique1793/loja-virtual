import { Copy, Eye, Monitor, Palette, Smartphone, X } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useCategories } from './category-store'
import { useCatalog } from './products'
import { storefrontCategoryPath, storefrontProductPath } from './storefront'
import { storefrontPath } from './storefront-cart'
import { defaultHome, httpsUrl } from './theme-home'
import { ThemeHomeEditor } from './theme-home-editor'
import { parseThemeHtml, renderTemplate } from './theme-html'
import { ThemeHistory, ThemeTemplateEditor } from './theme-template-editor'
import { templateDefinitions, templatePages, type TemplatePage } from './theme-templates'
import { contrastText, defaultTheme, sameTheme, themes, type StoreTheme, type ThemeVersion } from './theme-store'
import { Badge, Notice, PageHeading, PanelHeading } from './ui'

const checkoutPath = '/checkout-demo'

function readThemes() {
  try {
    return themes.read()
  } catch {
    return undefined
  }
}

export function ThemeSettings() {
  const [library, setLibrary] = useState(readThemes)
  const [selected, setSelected] = useState<StoreTheme>()
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string }>()

  function perform(action: () => void, message: string) {
    try {
      action()
      setLibrary(themes.read())
      setFeedback({ tone: 'success', text: message })
    } catch {
      setFeedback({ tone: 'error', text: 'Não foi possível atualizar os temas neste navegador.' })
    }
  }

  return <>
    <Link className="back-link" to="/configuracoes">Voltar às configurações</Link>
    <PageHeading title="Temas da loja" description="Personalize uma cópia do tema padrão e confira a vitrine antes de aplicá-la."
      action={<div className="theme-card-actions"><Link className="button button-secondary" to="/loja-teste"><Eye size={17} aria-hidden="true" /> Abrir Loja Teste</Link>
        <Link className="button button-secondary" to={checkoutPath}>Abrir checkout de demonstração</Link></div>} />
    {!library ? <Notice tone="error">Não foi possível carregar os temas locais.</Notice> : <>
      {feedback && <Notice tone={feedback.tone}>{feedback.text}</Notice>}
      {selected ? <ThemeEditor key={selected.id} theme={selected} active={library.active}
        versions={library.versions.filter((version) => version.theme.id === selected.id)}
        onBack={() => { setSelected(undefined); setFeedback(undefined) }}
        onSave={(draft) => perform(() => { themes.save(draft); setSelected(draft) }, 'Rascunho salvo neste navegador.')}
        onRestore={(id) => {
          let restored: StoreTheme | undefined
          perform(() => {
            restored = themes.restore(selected.id, id)
            setSelected(restored)
          }, 'Versão restaurada como rascunho.')
          return restored
        }} />
      : <div className="theme-library">
        {[defaultTheme, ...library.drafts].map((theme) => {
          const isActive = library.active.id === theme.id
          const differs = isActive && !sameTheme(library.active, theme)
          return <article key={theme.id} className="panel theme-card">
            <ThemeMiniature theme={theme} />
            <div className="theme-card-content">
              <h2>{theme.name}</h2>
              <Badge tone={isActive ? 'green' : 'neutral'}>{isActive ? 'Ativo na demonstração' : theme.id === defaultTheme.id ? 'Tema padrão' : 'Rascunho'}</Badge>
              {differs && <p className="settings-field-help">Há alterações salvas no rascunho.</p>}
              <div className="theme-card-actions">
                <Link className="button button-secondary" to={`${checkoutPath}?tema=${encodeURIComponent(theme.id)}`}>Prévia do checkout</Link>
                <Link className="button button-secondary" to={`/loja-teste?tema=${encodeURIComponent(theme.id)}`}>Prévia da vitrine</Link>
                {theme.id !== defaultTheme.id && <button className="button button-secondary" type="button"
                  onClick={() => { setFeedback(undefined); setSelected(theme) }}>Editar</button>}
                <button className="button button-secondary" type="button" onClick={() => perform(() => setSelected(themes.duplicate(theme.id)), 'Cópia criada como rascunho.')}>
                  <Copy size={16} aria-hidden="true" /> Duplicar
                </button>
                {(!isActive || differs) && <button className="button button-primary" type="button"
                  onClick={() => perform(() => themes.publish(theme.id), 'Tema publicado na vitrine e no checkout de demonstração.')}>Publicar na demonstração</button>}
              </div>
            </div>
          </article>
        })}
      </div>}
    </>}
  </>
}

const editorSections = { visual: 'Aparência e blocos', templates: 'Templates HTML', history: 'Histórico' }
type EditorSection = keyof typeof editorSections

function ThemeEditor({ theme, active, versions, onSave, onBack, onRestore }: {
  theme: StoreTheme; active: StoreTheme; versions: ThemeVersion[]
  onSave: (draft: StoreTheme) => void; onBack: () => void; onRestore: (id: string) => StoreTheme | undefined
}) {
  const [draft, setDraft] = useState(theme)
  const [error, setError] = useState('')
  const [section, setSection] = useState<EditorSection>('visual')
  const [page, setPage] = useState<TemplatePage>('home')
  const dirty = !sameTheme(draft, theme)
  useEffect(() => { window.scrollTo(0, 0) }, [])

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft.name.trim()) {
      setSection('visual')
      setError('Informe um nome para o tema.')
      return
    }
    const image = draft.home?.banner.image.trim()
    if (image && !httpsUrl(image)) {
      setSection('visual')
      setError('Informe um endereço de imagem HTTPS no banner principal.')
      return
    }
    if (draft.home?.additionalBanners?.some((banner) => banner.image.trim() && !httpsUrl(banner.image.trim()))) {
      setSection('visual')
      setError('Informe um endereço de imagem HTTPS válido nos banners adicionais.')
      return
    }
    const home = draft.home && { ...draft.home, banner: { ...draft.home.banner, image: image ?? '' }, additionalBanners: draft.home.additionalBanners?.map((banner) => ({ ...banner, image: banner.image.trim() })) }
    if (home) {
      try { parseThemeHtml(home.html) } catch (failure) {
        setSection('visual')
        setError(failure instanceof Error ? failure.message : 'Confira o HTML personalizado.')
        return
      }
    }
    for (const value of templatePages) {
      const source = draft.templates?.[value]
      if (source === undefined) continue
      try { renderTemplate(value, source) } catch (failure) {
        setSection('templates')
        setPage(value)
        setError(failure instanceof Error ? failure.message : 'Confira o template.')
        return
      }
    }
    setError('')
    const normalized = { ...draft, name: draft.name.trim(), ...(home ? { home } : {}) }
    setDraft(normalized)
    onSave(normalized)
  }

  return <div className="settings-split theme-editor-layout">
    <form className="editor-form" onSubmit={save}>
      <div className="theme-editor-sections" role="group" aria-label="Seções do editor">
        {(Object.keys(editorSections) as EditorSection[]).map((value) => <button key={value} type="button" className="button button-secondary"
          aria-pressed={section === value} onClick={() => { setSection(value); setError('') }}>{editorSections[value]}</button>)}
      </div>
      {section === 'visual' && <>
      <section className="panel" aria-labelledby="theme-editor">
        <PanelHeading id="theme-editor" title="Editar rascunho" icon={<Palette size={18} />} />
        <div className="form-grid">
          <label className="field span-two">Nome do tema<input name="themeName" required maxLength={80} value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
          <label className="field">Cor de destaque<input type="color" value={draft.accent} onChange={(event) => setDraft({ ...draft, accent: event.target.value })} /></label>
          <label className="field">Cor de fundo<input type="color" value={draft.background} onChange={(event) => setDraft({ ...draft, background: event.target.value })} /></label>
          <label className="field">Tipografia dos títulos<select value={draft.typography}
            onChange={(event) => setDraft({ ...draft, typography: event.target.value === 'serif' ? 'serif' : 'sans' })}>
            <option value="sans">Sem serifa</option><option value="serif">Com serifa</option>
          </select></label>
          <label className="field">Composição do checkout<select value={draft.layout}
            onChange={(event) => setDraft({ ...draft, layout: event.target.value === 'stacked' ? 'stacked' : 'split' })}>
            <option value="split">Resumo lateral</option><option value="stacked">Coluna única</option>
          </select></label>
          <label className="field">Cantos<select value={draft.corners}
            onChange={(event) => setDraft({ ...draft, corners: event.target.value === 'sharp' ? 'sharp' : 'soft' })}>
            <option value="soft">Arredondados</option><option value="sharp">Retos</option>
          </select></label>
        </div>
      </section>
      <ThemeHomeEditor home={draft.home ?? defaultHome} onChange={(home) => {
        setError('')
        setDraft((current) => ({ ...current, home }))
      }} />
      </>}
      {section === 'templates' && <ThemeTemplateEditor templates={draft.templates} page={page} onPage={(value) => { setPage(value); setError('') }}
        onChange={(templates) => {
          setError('')
          setDraft((current) => {
            const { templates: previous, ...rest } = current
            return Object.keys(templates).length ? { ...rest, templates } : previous ? rest : current
          })
        }} />}
      {section === 'history' && <ThemeHistory theme={theme} active={active} versions={versions} dirty={dirty} onRestore={(id) => {
        const restored = onRestore(id)
        if (restored) setDraft(restored)
      }} />}
      {error && <Notice tone="error">{error}</Notice>}
      <div className="form-actions">
        <button className="button button-secondary" type="button" onClick={onBack}>{dirty ? 'Voltar sem salvar' : 'Voltar aos temas'}</button>
        {dirty && <button className="button button-secondary" type="button" onClick={() => { setDraft(theme); setError('') }}>Descartar alterações</button>}
        <button className="button button-primary" type="submit" disabled={!dirty}>Salvar rascunho</button>
      </div>
    </form>
    <section className="panel" aria-labelledby="theme-preview">
      <PanelHeading id="theme-preview" title="Prévia da aparência" icon={<Eye size={18} />} />
      <div className="detail-body settings-stack">
        <ThemeMiniature theme={draft} />
        {dirty ? <p className="settings-field-help">Salve o rascunho para conferir o fluxo completo com essas alterações.</p>
          : <div className="theme-card-actions">
            <ThemePreview key={section === 'templates' ? page : 'home'} theme={theme} initialPage={section === 'templates' ? page : 'home'} />
            <Link className="text-button" to={`${checkoutPath}?tema=${encodeURIComponent(theme.id)}`}>Testar rascunho no checkout</Link>
          </div>}
      </div>
    </section>
  </div>
}

function ThemePreview({ theme, initialPage }: { theme: StoreTheme; initialPage: TemplatePage }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { products } = useCatalog()
  const categories = (useCategories() ?? []).filter((item) => item.active)
  const activeProducts = products.filter(({ status }) => status === 'ativo')
  const [open, setOpen] = useState(false)
  const [mobile, setMobile] = useState(false)
  const [page, setPage] = useState(initialPage)
  const [category, setCategory] = useState(categories[0]?.id ?? '')
  const [product, setProduct] = useState(activeProducts[0]?.id ?? '')
  const productId = activeProducts.find((item) => item.id === product)?.id ?? activeProducts[0]?.id
  const base = page === 'category' && category ? storefrontCategoryPath(category) : page === 'product' && productId ? storefrontProductPath(productId) : storefrontPath
  const path = `${base}?tema=${encodeURIComponent(theme.id)}`
  const missingProduct = page === 'product' && !productId

  return <>
    <button className="button button-secondary" type="button" onClick={() => {
      setOpen(true)
      dialog.current?.showModal()
    }}><Eye size={17} aria-hidden="true" /> Prévia da vitrine</button>
    <dialog className="theme-preview-dialog" ref={dialog} aria-labelledby="theme-preview-title" onClose={() => setOpen(false)}>
      <header className="theme-preview-toolbar">
        <h2 id="theme-preview-title">Prévia da vitrine</h2>
        <button className="icon-button" type="button" aria-label="Fechar prévia" onClick={() => dialog.current?.close()}><X size={18} aria-hidden="true" /></button>
        <div className="theme-preview-modes" role="group" aria-label="Tamanho da prévia">
          <button className="button button-secondary" type="button" aria-pressed={!mobile} onClick={() => setMobile(false)}><Monitor size={17} aria-hidden="true" /> Desktop</button>
          <button className="button button-secondary" type="button" aria-pressed={mobile} onClick={() => setMobile(true)}><Smartphone size={17} aria-hidden="true" /> Celular</button>
        </div>
        {!missingProduct && <a className="text-button" href={path} target="_blank" rel="noopener noreferrer">Abrir vitrine em outra aba</a>}
        <div className="theme-preview-selects">
          <label className="field">Página da prévia
            <select value={page} onChange={(event) => {
              const next = templatePages.find((value) => value === event.target.value)
              if (next) setPage(next)
            }}>
              {templatePages.map((value) => <option key={value} value={value}>{templateDefinitions[value].label}</option>)}
            </select>
          </label>
          {page === 'category' && <label className="field">Categoria da prévia
            <select value={category} onChange={(event) => {
              setCategory(event.target.value)
            }}>
              {categories.map((value) => <option key={value.id} value={value.id}>{value.name}</option>)}
            </select>
          </label>}
          {page === 'product' && !missingProduct && <label className="field">Produto da prévia
            <select value={productId} onChange={(event) => setProduct(event.target.value)}>
              {activeProducts.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>}
        </div>
      </header>
      {open && <div className="theme-preview-stage">
        {missingProduct ? <p>Cadastre um produto ativo para conferir esta prévia.</p>
          : <iframe className="theme-preview-frame" data-mobile={mobile} src={`${path}&visualizacao=editor`} title={`Loja Teste · ${templateDefinitions[page].label}`} />}
      </div>}
    </dialog>
  </>
}

function ThemeMiniature({ theme }: { theme: StoreTheme }) {
  const style = { '--theme-sample': theme.accent, '--theme-background': theme.background, '--theme-foreground': contrastText(theme.background), '--theme-radius': theme.corners === 'soft' ? '10px' : '3px' } as CSSProperties
  return <div className="theme-miniature" data-layout={theme.layout} data-type={theme.typography} style={style} aria-hidden="true">
    <div className="theme-miniature-brand"><span />Sua loja</div>
    <strong>Sua sacola</strong>
    <div className="theme-miniature-body"><span /><span /></div>
  </div>
}
