# Painel da Rarissimo Shop

Painel local de administração em React, TypeScript e Vite.

As regras de interface e os componentes reutilizáveis estão no [design system](./DESIGN-SYSTEM.md).

Os contratos atuais do front, os fluxos simulados e os pontos de conexão estão no [guia de integração do backend](./docs/integracao-backend.md).

## Executar

Use Node.js 22.12 ou superior.

```sh
npm install
npm run dev
```

Abra o endereço exibido pelo Vite, normalmente `http://127.0.0.1:5173`.

| Rota | Fluxo |
| --- | --- |
| `/visao-geral` | Indicadores, pedidos recentes, distribuição por status e alertas de estoque |
| `/produtos` | Catálogo com busca, filtros, ordenação e ajuste rápido de estoque |
| `/produtos/novo` | Cadastro por dados básicos, características, imagem e estoque |
| `/produtos/:id/editar` | Edição de um produto existente |
| `/produtos/categorias` | Busca, cadastro, edição, ordenação e ativação de categorias |
| `/produtos/marcas` | Cadastro e edição de marcas |
| `/produtos/caracteristicas` | Cadastro de características, opções e associação com categorias |
| `/pedidos` | Busca por número ou cliente e filtros por status e período |
| `/pedidos/:id` | Itens, totais, pagamento, entrega e histórico do pedido até a entrega |
| `/clientes` | Busca por nome ou e-mail e resumo das compras |
| `/clientes/:id` | Contato, total pago e histórico de pedidos do cliente |
| `/avaliacoes` e `/avaliacoes/:id` | Busca, consulta e moderação local de avaliações fictícias |
| `/carrinhos-abandonados` | Busca por cliente ou número e filtros por período e situação |
| `/carrinhos-abandonados/:id` | Itens, contato identificado e valor estimado |
| `/cupons` | Lista de cupons, busca e filtros por situação |
| `/promocoes` | Acesso a cupons e descontos progressivos |
| `/promocoes/progressivos` | Campanhas automáticas com busca e filtros |
| `/promocoes/progressivos/novo` e `/promocoes/progressivos/:id` | Cadastro e edição de campanhas e faixas |
| `/cupons/novo` e `/cupons/:id` | Cadastro e edição de descontos, validade e regras de aplicação |
| `/configuracoes` | Acesso às áreas de configuração |
| `/configuracoes/informacoes` | Identificação, atendimento e endereço de origem |
| `/configuracoes/dominios` | Cadastro de endereços e escolha do domínio principal |
| `/configuracoes/produtos` | Preferências de exibição, preço, estoque, variações e recomendações |
| `/configuracoes/compra` | Preferências de cadastro, carrinho, cancelamento e frete |
| `/configuracoes/pagamentos` | Preferências de Pix, cartão, boleto e prévia do checkout |
| `/configuracoes/frete` | Entrega por CEP, retirada, frete grátis e cotação fictícia |
| `/configuracoes/temas` | Editor visual, templates HTML, histórico, prévia e publicação local |
| `/checkout-demo` | Sacola, entrega, pagamento e confirmação fictícia |
| `/loja-teste` | Vitrine de demonstração com catálogo ativo, busca e categorias |
| `/loja-teste/categoria/:categoria` | Página de categoria e busca nos seus produtos |
| `/loja-teste/produto/:id` | Detalhe de produto e inclusão na sacola |
| `/loja-teste/cupons` | Cupons ativos selecionados para divulgação |
| `/checkout-demo?origem=vitrine` | Checkout com os itens escolhidos na Loja Teste |
| `/configuracoes/paginas-institucionais` | Listagem, cadastro e edição das páginas institucionais |

## Dados

O catálogo usa exemplos fictícios e salva inclusões, alterações e ajustes de estoque no `localStorage` do navegador. `src/catalog.ts` contém o adaptador local de produtos.

Categorias são armazenadas localmente com identificadores estáveis. Categorias existentes preservam os valores anteriores como identificadores, mantendo os vínculos com produtos, temas e promoções. Categorias inativas ficam disponíveis nos registros existentes e saem da navegação pública. Nos temas personalizados, selecione novas categorias no editor da home para exibi-las.

Marcas e características são armazenadas no navegador. Ao selecionar uma categoria no cadastro do produto, o formulário apresenta as características associadas. Os valores preenchidos acompanham o produto e aparecem na vitrine quando a característica estiver visível. A marca continua aceita como texto para preservar produtos anteriores. Uma marca vinculada a produtos precisa ser desvinculada antes de ser renomeada.

Os pedidos usam os exemplos fictícios de `src/order-data.ts`. O adaptador de `src/order-store.ts` registra as mudanças apenas no navegador. O fluxo simulado confirma o pagamento, inicia a separação, registra o envio e marca a entrega. A integração futura deverá consultar os pedidos e validar as transições na API.

A Visão geral usa o catálogo e os pedidos locais. Clientes é uma consulta agrupada pelo identificador do comprador nos pedidos. O total pago considera o valor final dos pedidos pagos, incluindo frete e descontos, com pedidos cancelados excluídos.

Carrinhos abandonados consulta os exemplos de `src/cart-data.ts`. O valor estimado soma os itens registrados no abandono.

Configurações usa exemplos e grava alterações no `localStorage`. A publicação de páginas e domínios, a aplicação das preferências na vitrine e a execução de regras de pedidos, entrega e e-mail dependem da integração com os serviços da loja.

Pagamentos usa o contrato `PaymentSettings` em `src/payment-settings-store.ts`. O array `methods` registra a ordem e a ativação de `pix`, `credit_card` e `boleto`. As preferências anteriores são carregadas com a ordem, a ativação e o limite de parcelas já salvos.

- `card` inclui os limites total e sem juros, o nome na fatura e a faixa de valor do pedido. Zero nos limites monetários deixa a respectiva ponta da faixa em aberto. A faixa considera o total original antes dos ajustes.
- `pix.expirationMinutes` é a duração solicitada para o QR Code. `null` usa o prazo padrão do provedor.
- Cartão e Pix registram o acréscimo fixo em centavos e o percentual em pontos-base (`100` equivale a `1%`). O percentual incide sobre o total original e o valor fixo é somado separadamente.
- `boleto.preferPix` é uma preferência. Ofereça o boleto híbrido quando o boleto estiver habilitado e a integração confirmar o suporte para a conta. A prévia permite simular essa capacidade.

A prévia usa um pedido fictício. Na integração, valide e calcule os valores no servidor e combine as preferências com os recursos da conta no provedor. Mantenha as credenciais privadas no servidor e use o fluxo de pagamento do provedor escolhido.

Frete e envio salva as regras no navegador e usa preços e prazos fictícios. A escolha entre Melhor Envio e Frenet permanece em avaliação. Consulte o [guia de integração de frete](./docs/integracao-frete.md) para as referências, os requisitos de dados e o fluxo de conexão ao checkout.

A Loja Teste usa os produtos ativos do catálogo local. A sacola guarda IDs e quantidades no navegador, consulta preços e estoque do catálogo e é esvaziada na confirmação fictícia. O checkout aberto diretamente continua disponível com uma sacola de exemplo. Ambos leem as preferências locais de frete e pagamento. A confirmação permanece na sessão da página. Ela não cria pedidos na administração nem emite cobranças, QR Codes ou etiquetas.

Cupons são salvos no navegador e podem ser aplicados e removidos no resumo da sacola e do checkout. Use `BEMVINDO10` para testar um desconto percentual. O campo segue a preferência **Mostrar campo de cupom no carrinho**. A confirmação simulada registra o uso local. O [guia de integração do backend](./docs/integracao-backend.md) descreve a ordem de cálculo e a validação de resgates.

Em **Promoções → Descontos progressivos**, crie faixas crescentes de quantidade ou subtotal e escolha os itens elegíveis. As campanhas são guardadas no navegador. A sacola aplica automaticamente a campanha com o maior desconto em reais e mostra quanto falta para a próxima faixa. Um cupom válido substitui o desconto progressivo.

## Temas da loja

O tema padrão e os rascunhos usam o contrato `StoreTheme` de `src/theme-store.ts`. A aparência é aplicada à vitrine e às três etapas do checkout. Em **Aparência e blocos**, o lojista pode configurar, reordenar e exibir banner, categorias, produtos em destaque e HTML. Os destaques usam produtos ativos do catálogo local. Temas anteriores usam os templates padrão até que recebam um template próprio.

Em **Templates HTML**, escolha Página inicial, Categoria ou Produto. O editor oferece variáveis de texto, como `{{nome}}` e `{{preco}}`, e blocos, como `{{catalogo}}`, `{{produtos}}`, `{{imagem}}` e `{{comprar}}`. Os blocos são componentes do aplicativo e só podem aparecer uma vez. O template precisa preservar o catálogo da home, os resultados da categoria e os controles de compra, nome e preço no detalhe. Use as classes de composição documentadas em `src/theme-templates.ts`. Variáveis são inseridas no conteúdo dos elementos.

Salve o rascunho antes de abrir **Prévia da vitrine** e escolha a página, o registro e a largura desejados. Volte à lista de temas para publicar na demonstração. As URLs da vitrine e do checkout aceitam `?tema=<id>` para abrir o rascunho salvo no mesmo navegador.

O **Histórico** guarda até 10 versões por tema editável, junto com o evento e a data. Restaurar copia a versão completa para o rascunho. Publique a versão restaurada para aplicá-la à vitrine. Temas, versões e publicação permanecem no `localStorage`.

O bloco HTML aceita elementos de conteúdo definidos em `src/theme-html.tsx`. Links usam HTTPS ou `#loja-produtos`, e imagens usam HTTPS com texto alternativo. O editor rejeita scripts, estilos inline, atributos de eventos e elementos fora da lista. A vitrine reconstrói o conteúdo com componentes React a partir dessa lista.

Para evoluir para lojas independentes, persista temas e versões por loja no servidor e use a versão publicada do domínio atual. Mantenha pagamento, dados da conta e integrações no fluxo controlado pelo aplicativo.

## Verificações

```sh
npm run typecheck
npm run build
```
