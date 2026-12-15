# Continuidade do backend

Este documento explica o que já existe no backend do Lojax, o que ainda não foi validado e como seguir. Leia junto com:

- [api/README.md](../api/README.md): comandos, rotas e túnel SSH;
- [infra/postgres/README.md](../infra/postgres/README.md): preparação dos bancos na VPS;
- [docs/integracao-backend.md](integracao-backend.md): contratos que o front espera.

## 1. Situação atual

| Item | Situação |
| --- | --- |
| Front (`src/`) | Sem alterações. Continua usando `localStorage` |
| Dados do `localStorage` | Preservados. Não são importados nem descartados |
| Pasta `api/` (marco 1) | Escrita. Compila (`npm run typecheck`) e o teste de unidade passa |
| Scripts da VPS (`infra/postgres/`) | Escritos. Ainda não executados |
| Bancos `lojax_dev` e `lojax_test` | Ainda não existem |
| Migração `0001` | Nunca executada. O SQL foi revisado à mão, mas não passou por um parser |
| Testes de integração (isolamento e login) | Nunca executados, porque dependem do banco de testes |
| Git | O projeto não é um repositório git |

O primeiro passo real é preparar os bancos e rodar a migração e os testes (seção 5). Até lá, considere o SQL não validado.

## 2. Decisões já tomadas (não reabrir sem falar com o responsável)

**Modelo de empresas**
- Cada empresa tem exatamente uma loja.
- Cada usuário pertence a uma única empresa, com senha e permissões próprias. Não existe login compartilhado.
- O e-mail é único em toda a plataforma.
- Empresas e proprietários são criados por um processo interno (`npm run company:create`), não por cadastro público.

**Como a empresa é identificada**
- No painel, pela sessão: o `company_id` vem do cadastro do usuário no momento do login.
- Na loja pública, pelo domínio da requisição, resolvido no servidor.
- O front nunca escolhe a empresa. Nenhuma rota aceita `company_id` no corpo, na query ou em cabeçalho.

**Endereços**
- Painel: um único endereço para todas as empresas (`painel.lojax.automaleads.com`).
- Lojas: subdomínios da plataforma (`<slug>.lojax.automaleads.com`). Domínios próprios ficam para depois.
- O domínio `lojax.automaleads.com` é temporário. Ele existe só no `.env` (`PANEL_ORIGIN`, `STORE_BASE_DOMAIN`). O banco guarda apenas o `slug` da loja. Não escreva domínios no código, nas regras de negócio nem em identificadores.

**Produtos (marco 2)**
- Imagens continuam como URLs.
- O estoque inicial é digitado no formulário do produto, mas é gravado como movimentação de entrada. O saldo tem uma única origem, inclusive nas variações.
- O SKU é único dentro da empresa, somando produtos e variações, e precisa continuar único mesmo com cadastros simultâneos.

**Estrutura do repositório**
- O front fica onde está. Não mover para `apps/admin`.
- A API fica em `api/`, com `package.json` próprio.

## 3. Arquitetura do marco 1

**Stack:** Node 22, TypeScript, Fastify 5, `pg`, `zod`, argon2id (`@node-rs/argon2`) e Vitest.

**Isolamento entre empresas**
- Um esquema `lojax`, compartilhado, com `company_id` em todas as tabelas.
- RLS com `ENABLE` e `FORCE` em todas as tabelas. A política é `company_id = lojax.current_company_id()` para leitura, criação e alteração.
- A API define a empresa por transação com `withCompany(pool, companyId, fn)`, em [api/src/db.ts](../api/src/db.ts), que executa `set_config('app.company_id', …, true)`.
- O `company_id` tem valor padrão `lojax.current_company_id()`. Por isso um `INSERT` não precisa informá-lo, e informar outra empresa é recusado.
- As chaves estrangeiras são compostas, `(company_id, id)`, para que uma linha nunca aponte para outra empresa.

**Usuários do banco (por ambiente: `dev` e `test`)**

| Usuário | Login | Uso |
| --- | --- | --- |
| `lojax_<env>_owner` | Sim | Dono do esquema. Roda migrações e cria empresas |
| `lojax_<env>_app` | Sim | Usado pela API. Não é dono de nada, não ignora RLS e não pode apagar linhas |
| `lojax_<env>_auth` | Não | Dono das funções de login (`SECURITY DEFINER`) |

**Login sem sessão.** Antes do login ainda não há empresa definida, então a RLS esconderia o usuário. O login passa por quatro funções do usuário `auth`: `auth_find_login`, `auth_create_session`, `auth_resolve_session` e `auth_revoke_session`.
- A API não lê `password_hash` nem a tabela `sessions` diretamente.
- `auth_find_login` é o único caminho que atravessa empresas e devolve só os dados mínimos para conferir a senha.

**Sessão**
- O token tem 32 bytes aleatórios. O banco guarda só o SHA-256 dele.
- O cookie se chama `__Host-lojax_sessao` em HTTPS. É `HttpOnly`, `SameSite=Lax` e não tem `Domain`, por isso nunca é enviado aos subdomínios das lojas.
- Requisições que alteram dados em `/api/admin/*` exigem `Origin` igual a `PANEL_ORIGIN`.

**Proteções contra o banco errado.** Cada banco recebe um marcador (`lojax:desenvolvimento` ou `lojax:testes-descartavel`). Todo comando que grava confere antes o nome do banco, o marcador e o usuário conectado, em [api/src/database-guard.ts](../api/src/database-guard.ts). A limpeza dos testes faz `TRUNCATE` das tabelas e só roda com o marcador de testes. Nenhum código apaga ou recria bancos.

**Migrações**
- O executor é [api/src/migrations.ts](../api/src/migrations.ts). Usa uma transação por arquivo, uma trava, e grava o checksum de cada arquivo.
- Ele falha se uma migração já aplicada for editada.
- Nunca altere um arquivo já aplicado. Crie um `0002_…sql` novo.
- Os marcadores `{{app_role}}` e `{{auth_role}}` são substituídos pelos nomes reais do ambiente.

**Permissões do painel**
- [api/src/auth/permissions.ts](../api/src/auth/permissions.ts) copia os módulos, níveis e papéis de [src/access-store.ts](../src/access-store.ts).
- O teste [api/tests/unit/permissions-contract.test.ts](../api/tests/unit/permissions-contract.test.ts) falha se os dois divergirem. Ao mudar permissões no front, atualize a API.

## 4. Regras de trabalho

1. **Não execute migrações nem testes de integração** sem autorização do responsável.
2. **Não apague nem recrie bancos.** O banco de testes só pode ter as tabelas esvaziadas, e só porque tem o marcador `lojax:testes-descartavel`.
3. **Não altere bancos nem usuários de outros sistemas da VPS.** O projeto não tem acesso de administrador ao PostgreSQL. Os scripts de `infra/postgres/` são executados pelo responsável.
4. **Senhas** ficam só no `api/.env`, que fica fora do git. Nunca em código, chat ou commits.
5. **Toda consulta da API com dados de empresa passa por `withCompany`.** Não use o pool do `owner` na API.
6. **Toda tabela nova** precisa de:
   - `company_id` com valor padrão `lojax.current_company_id()`;
   - RLS `ENABLE` e `FORCE`;
   - a política `company_isolation`;
   - privilégios explícitos para o usuário `app`, sem `DELETE` quando houver histórico;
   - casos novos em `tests/isolation.test.ts`.
7. **Não mude o front nem os dados do `localStorage`** antes de combinar a troca do adaptador correspondente.

## 5. Como retomar

### 5.1 Preparar os bancos (responsável, na VPS)

Siga [infra/postgres/README.md](../infra/postgres/README.md):

1. `01-verificar-ambiente.sql` (só leitura). Confira se a versão é 14 ou superior, se todos os nomes estão livres e se o `template0` usa UTF-8.
2. `02-preparar-banco.sql`, uma vez com `env=dev` e outra com `env=test`. As senhas são digitadas no terminal.
3. Linhas do `pg_hba.conf`, recarregadas com `pg_reload_conf()`.
4. `03-verificar-isolamento.sql`, `04-objetos-publicos.sql` e a tentativa real de conexão, que deve ser recusada.

### 5.2 Preparar o PC

```sh
# terminal 1: túnel (deixar aberto)
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:15432:127.0.0.1:5432 usuario@IP_DA_VPS

# terminal 2
cd api
cp .env.example .env      # preencher as senhas localmente
npm install
npm run typecheck
npm run test:unit
```

### 5.3 Validar o marco 1, nesta ordem

| Passo | Comando | Grava? |
| --- | --- | --- |
| 1 | `npm run db:verificar` | Não |
| 2 | `npm run migrate -- --verificar` | Não |
| 3 | `npm run migrate` | Sim, só no `lojax_dev`. Pedir autorização |
| 4 | `npm test` | Sim, só no `lojax_test`. Pedir autorização |
| 5 | `npm run company:create` (empresa de demonstração) | Sim, só no `lojax_dev` |
| 6 | `npm run dev`, depois login via `curl` com `Origin` do painel | Só sessões |

Pontos de atenção na primeira execução:
- **SQL nunca executado.** Erros de sintaxe na `0001` são possíveis. Se a migração falhar, ela é desfeita inteira. Enquanto não tiver sido aplicada com sucesso em nenhum banco, a `0001` pode ser corrigida no próprio arquivo.
- **`auth_create_session`** foi reescrita com `RETURNING … INTO` seguido de `RETURN QUERY SELECT`. Confira-a nos testes de login.
- **Testes de isolamento:** se algum falhar, a falha indica uma brecha real. Não afrouxe o teste para fazê-lo passar.

## 6. Próximo passo: marco 2 (produtos e estoque)

Ainda não aprovado. Proposta:

**Tabelas** (todas com `company_id` e RLS)
- `categories`, se a tela de categorias for migrada junto.
- `products`: dados gerais, status de publicação, imagens como `text[]` ou tabela de URLs, e campos fiscais conforme `src/fiscal.ts`.
- `product_variant_axes`: os eixos de variação do produto, como tamanho e cor.
- `product_items`: a unidade que tem SKU e estoque. É `kind = 'principal'` para produto sem variação e `kind = 'variacao'` para cada combinação. Guarda:
  - `sku` e `sku_key` (SKU normalizado);
  - `on_hand`, o saldo;
  - `UNIQUE (company_id, sku_key)`. Esse índice único garante SKU único entre produtos e variações, mesmo com cadastros simultâneos. A API traduz o erro `23505` em mensagem de campo.
- `stock_movements`: histórico das movimentações, sem `UPDATE` nem `DELETE` para o usuário `app`.

**Saldo com uma única origem**
- `on_hand` só muda pela função `lojax.stock_apply_movement(item_id, tipo, quantidade, motivo)`. Ela trava a linha, grava a movimentação e atualiza o saldo na mesma transação.
- Privilégios por coluna impedem o usuário `app` de atualizar `on_hand` diretamente.
- O estoque inicial do formulário vira uma movimentação de `entrada` dentro da mesma transação que cria o produto e as variações.

**API**
- `/api/admin/produtos`: listar, ver, criar, editar e alterar status.
- `/api/admin/estoque/movimentacoes`.
- Formatos de resposta compatíveis com `Product` e `ProductVariant` de [src/catalog.ts](../src/catalog.ts) e com [docs/integracao-backend.md](integracao-backend.md).
- Permissões do módulo `produtos` e `estoque`.

**Testes**
- Isolamento das tabelas novas, nos mesmos moldes de `tests/isolation.test.ts`.
- SKU duplicado entre produto e variação.
- Corrida com duas transações cadastrando o mesmo SKU.
- O saldo só muda por movimentação.

**Front:** trocar o adaptador `catalog` do `localStorage` pela API fica para depois do marco 2, combinado à parte. Os dados atuais do `localStorage` continuam intactos.

## 7. Depois (fora do escopo atual)

**Loja pública**
- DNS curinga e certificado para `*.STORE_BASE_DOMAIN`.
- Rotas `/api/store/*` no mesmo domínio da loja.
- O proxy sobrescreve `X-Forwarded-Host`, e a API confia nele só quando a requisição vem do proxy (`TRUST_PROXY`).
- Resolução: um host sob o domínio base é procurado em `stores.slug`. Qualquer outro host é procurado em `store_domains` verificados.

**Outros itens**
- Domínios próprios com verificação.
- Convite e redefinição de senha de usuários.
- Tela de usuários do painel ligada à API.
- Limite de tentativas de login compartilhado entre instâncias. Hoje ele fica em memória, o que serve para uma instância só.
