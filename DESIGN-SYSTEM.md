# Design system da Raríssimo Shop

O painel usa a proposta visual em [telasv2](./telasv2) como referência. Os tokens vivem em [src/tokens.css](./src/tokens.css), os estilos compartilhados em [src/styles.css](./src/styles.css) e os componentes em [src/ui.tsx](./src/ui.tsx). Use esses arquivos ao criar ou revisar uma tela.

## Fundamentos

| Uso | Tokens | Valores |
| --- | --- | --- |
| Ação principal e foco | `--primary`, `--primary-hover`, `--primary-faint` | `#5B21B6`, `#4C1D95`, `#EDE9FE` |
| Navegação | `--sidebar`, `--sidebar-active`, `--on-sidebar`, `--sidebar-muted` | `#191026`, `#3A245C`, `#F4F2F8`, `#A69BB8` |
| Fundo da página e painéis | `--canvas`, `--surface`, `--surface-muted` | `#F7F7F9`, `#FFFFFF`, `#F3F4F6` |
| Texto, borda e controles | `--ink`, `--muted`, `--border`, `--control-border` | `#111827`, `#4B5563`, `#E5E7EB`, `#8792A1` |

- Use **Inter** para a interface e **JetBrains Mono** na classe `.code` para SKUs e identificadores alfanuméricos. As duas fontes são servidas pelo projeto. Use `.metric` para alinhamento tabular de números e `.amount.align-end` para valores em tabelas.
- A escala de texto é de 30 px para título, 20 px para seção, 28 px para indicador, 16 px para texto corrido, 14 px para controles e 13 px para metadados.
- Use a escala de espaçamento de **4, 8, 12, 16, 24 e 32 px**. Prefira raio de 8 px em controles, 12 px em painéis e formato de pílula em status. As mudanças de estado usam 120 ms e respeitam a preferência por movimento reduzido.
- Use ícones **Lucide** entre 16 e 20 px. Dê um nome acessível aos controles que têm apenas ícone. Ícones ao lado de um rótulo podem ser decorativos.

## Estrutura das telas

- Use `Layout` para a marca, o menu ativo e o contexto da página. A navegação lateral fica visível a partir de **1024 px** e vira um menu lateral modal abaixo desse limite. O diálogo permite fechar pelo botão, pelo fundo e por **Esc**.
- Aplique `PageHeading` uma vez por tela. Coloque a ação principal à direita em desktop e abaixo do título em telas estreitas. Use um `PanelHeading` quando o painel precisar de um título próprio.
- Nas listas, agrupe busca, filtros e ordenação acima dos resultados. Use `ListFooter` para contagem e paginação, e `EmptyState` com uma ação para limpar o filtro quando ela ajudar a recuperar resultados.
- As tabelas usam `.table-wrap` e `.record-table`, com cabeçalhos semânticos. A **620 px** ou menos, as linhas empilham seus campos e usam `data-label` para identificar cada valor. Os dados relevantes continuam disponíveis nesse formato.
- Use links para abrir registros e botões para comandos. Use um diálogo nativo para tarefas curtas, como ajustar estoque, e uma rota de detalhe para consultas que têm histórico, navegação entre registros ou várias ações.

## Componentes compartilhados

| Necessidade | Componente ou classe | Referência |
| --- | --- | --- |
| Título e ação principal | `PageHeading`, `.button.button-primary` | Produtos |
| Painel e ação de seção | `.panel`, `PanelHeading`, `.text-button` | Visão geral |
| Indicadores | `.stats`, `Stat`, `.stats-compact` | Visão geral e Produtos |
| Busca, seleção e datas | `SearchField`, `FilterField`, `DateField`, `.filters` | Produtos, Pedidos e Clientes |
| Filtro por uma opção | `FilterGroup` com estado `aria-pressed` | Status e período |
| Feedback de ação | `Notice` com `tone="success"` ou `tone="error"` | Estoque e pedidos |
| Formulário de edição | `.editor-form`, `.form-grid`, `.field`, `.form-actions` e `PanelHeading` | Produtos e Configurações |
| Acesso a áreas de uma seção | `.settings-grid` com links `.panel.settings-card` | Configurações |
| Estado e inicialização | `Badge`, `EmptyState`, `MissingPage` | Listas e detalhes |
| Tabela de pedidos | `OrderTable` em `src/order-view.tsx` | Visão geral, Pedidos e Clientes |

### Tons de status

| Tom | Fundo | Uso |
| --- | --- | --- |
| `purple` | `#EDE9FE` | Em separação |
| `green` | `#DCFCE7` | Ativo, entregue, sucesso |
| `blue` | `#DBEAFE` | Enviado ou informativo |
| `amber` | `#FEF3C7` | Em aberto, rascunho, estoque baixo |
| `red` | `#FEE2E2` | Cancelado, estoque zerado ou erro |
| `neutral` | `#F3F4F6` | Inativo ou quantidade sem alerta |

Sempre acompanhe a cor de um rótulo ou valor. Use `dot={false}` para quantidades e mantenha o ponto nos estados.

### Exemplo de seção

```tsx
<section className="panel" aria-labelledby="estoque-titulo">
  <PanelHeading
    id="estoque-titulo"
    title="Atenção ao estoque"
    action={<Link className="text-button" to={lowStockRoute}>Gerenciar</Link>}
  />
  <div className="detail-body">
    <Badge tone="red" dot={false}>0 un.</Badge>
  </div>
</section>
```

## Critérios para novas telas

1. Reutilize os tokens e os componentes antes de criar uma variante.
2. Defina estados vazio, erro, foco e seleção. Valide teclado, leitura dos rótulos e layout em **390 px** e **1280 px**.
3. Mantenha filtros e página na URL quando fizerem parte da navegação. Preserve os filtros no retorno do detalhe.
4. Formate valores em reais e datas de pedidos no fuso de São Paulo. O filtro de datas aceita `DD/MM/AAAA` e grava o valor em ISO na URL.
5. Vincule indicadores e ações a dados e rotas utilizáveis. A Movimentação da loja usa a data de registro dos pedidos e o status atual para calcular envios em trânsito. Visitas, carrinhos abandonados e produtos mais vistos dependem de uma fonte de dados própria.
