# Integração de frete e envio

A escolha entre Melhor Envio e Frenet está em avaliação. A tela [Frete e envio](../src/shipping-settings.tsx) salva preferências por navegador e simula entrega econômica, expressa e retirada. A regra de frete grátis usa o subtotal informado e incide sobre a entrega econômica. A exibição da alternativa expressa segue a preferência existente em **Cadastro e compra**.

## Referências para implementação

| Provedor | Cotação | Autenticação e operação |
| --- | --- | --- |
| Melhor Envio | `POST /api/v2/me/shipment/calculate` com CEPs e produtos ou volumes. [Cotação de fretes](https://docs.melhorenvio.com.br/docs/cotacao-de-fretes) | OAuth 2.0 com renovação de token e cabeçalho `User-Agent` identificado. A compra de etiquetas usa um fluxo próprio. [Introdução à API](https://docs.melhorenvio.com.br/reference/introducao-api-melhor-envio) · [Autenticação](https://docs.melhorenvio.com.br/docs/autenticacao) · [Sandbox](https://docs.melhorenvio.com.br/docs/sandbox) · [Compra de fretes](https://docs.melhorenvio.com.br/reference/compra-de-fretes-1) |
| Frenet | `POST /shipping/quote` com CEPs, valor do pedido e itens. A pré-cotação serve à vitrine e ao checkout. A pós-cotação serve à operação de etiquetas e pode retornar valores diferentes. [Referência de cotação](https://docs.frenet.com.br/reference/calculateshippingquote) · [Pré-cotação e pós-cotação](https://docs.frenet.com.br/docs/pre-cotacao-pos-cotacao) | A referência de cotação usa o token do cliente no cabeçalho `token`. O guia de parceiros também descreve o Partner Token e o processo de homologação. Confirme com a Frenet os requisitos da modalidade escolhida e a URL HTTPS antes de enviar credenciais. [Guia inicial](https://docs.frenet.com.br/docs/getting-started) · [Autenticação](https://docs.frenet.com.br/docs/autenticacao) · [Homologação](https://docs.frenet.com.br/docs/processo-de-homologa%C3%A7%C3%A3o) |

## Conexão com o painel e o checkout

1. Leia o CEP de origem de **Configurações → Informações da loja**. Obtenha o CEP de destino e os itens do carrinho. O catálogo atual ainda precisa de peso e dimensões para cotação real, além de uma definição de embalagem quando houver mais de um item.
2. Faça a cotação no servidor. Guarde tokens e segredos no backend. Converta os valores vindos do provedor para centavos e normalize cada opção com ID do serviço, transportadora, nome, preço e prazo. Mantenha o ID retornado pelo provedor para a etapa de expedição.
3. Combine as opções reais com retirada e frete grátis no servidor. Se houver uma regra de frete grátis também no provedor, defina onde ela será aplicada para evitar descontos duplicados. Calcule e confirme novamente o valor ao finalizar o pedido, tratando falta de cobertura e indisponibilidade do provedor como estados distintos.
4. Valide a cotação primeiro em homologação. Trate geração de etiqueta, compra de frete e rastreamento como operações posteriores do pedido.

Para comparar os provedores, cote os mesmos CEPs e embalagens e registre cobertura, preço, prazo e disponibilidade de etiquetas e rastreamento para a conta da loja. Inclua pelo menos um carrinho de vários itens, um destino sem cobertura e um pedido no limite do frete grátis.
