type Values = Record<string, string | boolean>

interface Field {
  name: string
  label: string
  initial: string | boolean
  kind?: 'email' | 'tel' | 'number' | 'textarea'
  options?: readonly (readonly [string, string])[]
  required?: boolean
  max?: number
  when?: readonly [string, string | boolean]
  hint?: string
}

interface Group {
  title: string
  fields: Field[]
}

export interface Preferences {
  key: string
  title: string
  description: string
  groups: Group[]
}

const ordering = [['relevancia', 'Padrão da loja'], ['nome', 'Nome (A–Z)'], ['menor', 'Menor preço'], ['maior', 'Maior preço'], ['novidades', 'Mais recentes']] as const
const requiredDocument = [['opcional', 'Opcional'], ['obrigatorio', 'Obrigatório']] as const
export const states = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ')

export const storeProfile: Preferences = {
  key: 'rarissimo-shop:settings:profile:v1',
  title: 'Informações da loja',
  description: 'Identificação, canais de atendimento e endereço de origem dos envios.',
  groups: [
    { title: 'Identificação', fields: [
      { name: 'name', label: 'Nome da loja', initial: 'Raríssimo Shop', required: true, max: 120 },
      { name: 'registration', label: 'Tipo de cadastro', initial: '', options: [['', 'Selecione'], ['pf', 'Pessoa física'], ['pj', 'Pessoa jurídica']] },
      { name: 'legalName', label: 'Razão social', initial: '', when: ['registration', 'pj'] },
      { name: 'companyDocument', label: 'CNPJ', initial: '', max: 18, when: ['registration', 'pj'] },
      { name: 'representative', label: 'Responsável pela loja', initial: '' },
      { name: 'description', label: 'Descrição da loja', initial: 'Acessórios para jogos, organização e dia a dia.', kind: 'textarea', max: 500 },
      { name: 'footer', label: 'Informações adicionais para o rodapé', initial: '', kind: 'textarea', max: 500 },
    ] },
    { title: 'Atendimento', fields: [
      { name: 'email', label: 'E-mail principal', initial: 'atendimento@example.com', kind: 'email' },
      { name: 'secondaryEmail', label: 'E-mail alternativo', initial: '', kind: 'email' },
      { name: 'phone', label: 'Telefone principal', initial: '(11) 0000-0000', kind: 'tel', max: 30 },
      { name: 'secondaryPhone', label: 'Telefone alternativo', initial: '', kind: 'tel', max: 30 },
      { name: 'transactionalEmail', label: 'E-mail para notificações de pedidos', initial: '', kind: 'email' },
      { name: 'supportHours', label: 'Horário de atendimento', initial: '' },
    ] },
    { title: 'Origem dos envios', fields: [
      { name: 'postalCode', label: 'CEP', initial: '', max: 9 },
      { name: 'street', label: 'Logradouro', initial: '' },
      { name: 'number', label: 'Número', initial: '', max: 20 },
      { name: 'complement', label: 'Complemento', initial: '' },
      { name: 'district', label: 'Bairro', initial: '' },
      { name: 'city', label: 'Cidade', initial: '' },
      { name: 'state', label: 'Estado', initial: '', options: [['', 'Selecione'], ...states.map((state) => [state, state] as const)] },
    ] },
  ],
}

export const productPreferences: Preferences = {
  key: 'rarissimo-shop:settings:products:v1',
  title: 'Produtos e vitrine',
  description: 'Escolha como os produtos aparecem na loja e registre as regras de estoque.',
  groups: [
    { title: 'Página do produto', fields: [
      { name: 'brand', label: 'Mostrar a marca no produto e no carrinho', initial: true },
      { name: 'reference', label: 'Mostrar a referência do produto', initial: true },
      { name: 'availability', label: 'Mostrar a disponibilidade no produto', initial: true },
      { name: 'quantity', label: 'Mostrar a quantidade em estoque', initial: false },
      { name: 'warranty', label: 'Mostrar informações de garantia', initial: false },
      { name: 'warrantyText', label: 'Texto de garantia', initial: '', kind: 'textarea', max: 2500, when: ['warranty', true] },
      { name: 'launch', label: 'Mostrar a data de lançamento', initial: false },
      { name: 'launchLabel', label: 'Rótulo da data de lançamento', initial: 'Data de lançamento', when: ['launch', true], required: true },
      { name: 'shippingQuote', label: 'Mostrar simulador de frete', initial: true },
    ] },
    { title: 'Catálogo e busca', fields: [
      { name: 'layout', label: 'Visualização', initial: 'galeria', options: [['galeria', 'Galeria'], ['lista', 'Lista']] },
      { name: 'columns', label: 'Colunas da galeria', initial: '3', options: [['2', '2 colunas'], ['3', '3 colunas'], ['4', '4 colunas']], when: ['layout', 'galeria'] },
      { name: 'searchOrder', label: 'Ordenação da busca', initial: 'relevancia', options: ordering },
      { name: 'categoryOrder', label: 'Ordenação nas categorias', initial: 'relevancia', options: ordering },
      { name: 'perPage', label: 'Produtos por página', initial: '15', options: [['12', '12'], ['15', '15'], ['24', '24'], ['36', '36']] },
      { name: 'featuredCount', label: 'Limite de destaques na página inicial', initial: '12', kind: 'number', required: true, max: 48 },
      { name: 'catalogAvailability', label: 'Mostrar disponibilidade no catálogo e na busca', initial: false },
      { name: 'featuredFirst', label: 'Exibir destaques no início do catálogo', initial: false },
      { name: 'emptyCategories', label: 'Mostrar categorias vazias', initial: false },
      { name: 'recent', label: 'Mostrar produtos vistos recentemente', initial: false },
      { name: 'popularSearches', label: 'Mostrar termos mais buscados', initial: false },
    ] },
    { title: 'Preço e estoque', fields: [
      { name: 'paymentName', label: 'Mostrar o nome da forma de pagamento junto do preço', initial: true },
      { name: 'installments', label: 'Mostrar preço parcelado', initial: false },
      { name: 'stockEvent', label: 'Momento previsto para baixar estoque', initial: 'pagamento', options: [['pedido', 'Ao registrar o pedido'], ['pagamento', 'Ao confirmar o pagamento']] },
      { name: 'outOfStock', label: 'Quando o estoque chega a zero', initial: 'bloquear', options: [['bloquear', 'Marcar como indisponível'], ['permitir', 'Permitir encomenda']] },
      { name: 'cartQuantity', label: 'Mostrar estoque disponível no carrinho', initial: false },
    ] },
    { title: 'Variações', fields: [
      { name: 'variantLayout', label: 'Visualização das variações', initial: 'lista', options: [['lista', 'Lista'], ['botoes', 'Botões']] },
      { name: 'variantOrder', label: 'Ordem das variações', initial: 'cadastro', options: [['cadastro', 'Ordem de cadastro'], ['nome', 'Nome (A–Z)']] },
      { name: 'selectSingleVariant', label: 'Selecionar automaticamente quando há uma única variação', initial: true },
      { name: 'individualVariant', label: 'Exibir cada variação como item do catálogo', initial: false },
      { name: 'variantPrice', label: 'Mostrar o preço de cada variação', initial: false },
      { name: 'multipleVariants', label: 'Permitir escolher várias variações de uma vez', initial: false },
    ] },
    { title: 'Interação e recomendações', fields: [
      { name: 'reviews', label: 'Avaliações', initial: 'desativadas', options: [['desativadas', 'Desativadas'], ['moderacao', 'Com aprovação manual'], ['automaticas', 'Visíveis após envio']] },
      { name: 'restockAlert', label: 'Oferecer aviso de reposição', initial: false },
      { name: 'compare', label: 'Permitir comparar produtos', initial: false },
      { name: 'relatedProduct', label: 'Mostrar relacionados ao adicionar ao carrinho', initial: false },
      { name: 'relatedCart', label: 'Mostrar relacionados no carrinho', initial: false },
    ] },
  ],
}

export const purchasePreferences: Preferences = {
  key: 'rarissimo-shop:settings:purchase:v1',
  title: 'Cadastro e compra',
  description: 'Defina as preferências de cadastro de clientes, carrinho, pedidos e entrega.',
  groups: [
    { title: 'Cadastro de clientes', fields: [
      { name: 'individual', label: 'Aceitar cadastro de pessoa física', initial: true },
      { name: 'cpf', label: 'CPF no cadastro de pessoa física', initial: 'opcional', options: requiredDocument, when: ['individual', true] },
      { name: 'company', label: 'Aceitar cadastro de pessoa jurídica', initial: true },
      { name: 'cnpj', label: 'CNPJ no cadastro de pessoa jurídica', initial: 'obrigatorio', options: requiredDocument, when: ['company', true] },
      { name: 'companyCpf', label: 'Solicitar também o CPF do responsável', initial: false, when: ['company', true] },
      { name: 'approval', label: 'Exigir aprovação antes do primeiro acesso', initial: false },
      { name: 'loginCatalog', label: 'Restringir o catálogo a clientes autenticados', initial: false },
      { name: 'address', label: 'Pedir endereço no cadastro simplificado', initial: false },
      { name: 'birthdate', label: 'Tornar data de nascimento obrigatória', initial: false },
      { name: 'emailFirst', label: 'Pedir e-mail antes de abrir o cadastro', initial: true },
      { name: 'phones', label: 'Telefone obrigatório', initial: 'um', options: [['nenhum', 'Nenhum'], ['um', 'Pelo menos um'], ['celular', 'Celular'], ['ambos', 'Fixo e celular']] },
      { name: 'ageLimit', label: 'Definir faixa etária para cadastro e compra', initial: false },
      { name: 'minAge', label: 'Idade mínima', initial: '18', kind: 'number', max: 120, required: true, when: ['ageLimit', true] },
      { name: 'maxAge', label: 'Idade máxima', initial: '120', kind: 'number', max: 120, required: true, when: ['ageLimit', true] },
    ] },
    { title: 'Carrinho e finalização', fields: [
      { name: 'cartFlow', label: 'Ao adicionar um produto', initial: 'ficar', options: [['ficar', 'Continuar na página'], ['carrinho', 'Abrir carrinho'], ['checkout', 'Ir para a finalização']] },
      { name: 'coupon', label: 'Mostrar campo de cupom no carrinho', initial: true },
      { name: 'terms', label: 'Exigir aceite dos termos na finalização', initial: false },
      { name: 'recoveryDelay', label: 'Lembrete de carrinho abandonado', initial: '0', options: [['0', 'Desativado'], ['30', 'Após 30 minutos'], ['60', 'Após 1 hora'], ['1440', 'Após 1 dia']] },
    ] },
    { title: 'Prazos de cancelamento', fields: [
      { name: 'pendingDays', label: 'Pedidos pendentes (dias)', initial: '0', kind: 'number', required: true, max: 365, hint: 'Use 0 para deixar a regra desativada.' },
      { name: 'unpaidDays', label: 'Pedidos aguardando pagamento (dias)', initial: '0', kind: 'number', required: true, max: 365, hint: 'Use 0 para deixar a regra desativada.' },
    ] },
    { title: 'Opções de frete', fields: [
      { name: 'shippingDefault', label: 'Seleção inicial de entrega', initial: 'manual', options: [['manual', 'Deixar o cliente escolher'], ['menor', 'Selecionar a menor tarifa'], ['rapido', 'Selecionar o menor prazo']] },
      { name: 'carrierIcons', label: 'Mostrar ícones das transportadoras', initial: true },
      { name: 'freeAlternatives', label: 'Mostrar alternativas mesmo com frete grátis', initial: true },
      { name: 'postalFallback', label: 'Prever opção de contingência para Correios', initial: false },
    ] },
  ],
}

export function isVisible(field: Field, values: Values) {
  return !field.when || values[field.when[0]] === field.when[1]
}

function fieldsOf(preferences: Preferences) {
  return preferences.groups.flatMap((group) => group.fields)
}

export function readPreferences(preferences: Preferences): Values {
  const raw = localStorage.getItem(preferences.key)
  const stored: unknown = raw === null ? {} : JSON.parse(raw)
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) throw new Error('Preferências locais inválidas.')

  return Object.fromEntries(fieldsOf(preferences).map((field): [string, string | boolean] => {
    const value = (stored as Record<string, unknown>)[field.name]
    if (typeof field.initial === 'boolean') return [field.name, typeof value === 'boolean' ? value : field.initial]
    if (typeof value !== 'string' || (field.options && !field.options.some(([option]) => option === value))) {
      return [field.name, field.initial]
    }
    return [field.name, value]
  }))
}

export function savePreferences(preferences: Preferences, values: Values) {
  const normalized = Object.fromEntries(fieldsOf(preferences).map(({ name, initial }) => {
    const value = values[name]
    return [name, typeof value === 'string' ? value.trim() : value ?? initial]
  }))
  for (const field of fieldsOf(preferences)) {
    if (!isVisible(field, normalized)) continue
    const value = normalized[field.name]
    if (field.required && value === '') return `Preencha o campo “${field.label}”.`
    if (field.kind === 'number' && (!/^\d+$/.test(String(value)) || Number(value) > (field.max ?? Infinity))) {
      return `Informe um número inteiro entre 0 e ${field.max} em “${field.label}”.`
    }
  }
  if (preferences.key === purchasePreferences.key && normalized.ageLimit && Number(normalized.minAge) > Number(normalized.maxAge)) {
    return 'A idade mínima deve ser menor ou igual à idade máxima.'
  }
  if (preferences.key === storeProfile.key && normalized.postalCode && !/^\d{5}-?\d{3}$/.test(String(normalized.postalCode))) {
    return 'Informe um CEP com oito dígitos.'
  }
  localStorage.setItem(preferences.key, JSON.stringify(normalized))
}
