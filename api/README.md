# API do Lojax

API compartilhada por todas as empresas, com os dados de cada uma separados por `company_id` e isolados por políticas RLS do PostgreSQL. Ela fica em uma pasta própria: o front (`../src`) e os dados do `localStorage` continuam como estão.

Escopo do **marco 1**:
- empresas, lojas, domínios próprios (só a tabela) e usuários;
- sessões e login do painel;
- isolamento entre empresas.

Produtos e estoque ficam para o marco 2.

## Pré-requisitos

1. Node.js 22.12 ou superior.
2. Bancos `lojax_dev` e `lojax_test` preparados na VPS conforme [infra/postgres/README.md](../infra/postgres/README.md).
3. Túnel SSH aberto (abaixo).
4. `api/.env` criado a partir de `.env.example`, com as senhas preenchidas por você. Não cole as senhas no chat.

## Túnel SSH

O PostgreSQL não precisa ser exposto à internet. Em um terminal separado no PC, deixe aberto:

```sh
ssh -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -L 127.0.0.1:15432:127.0.0.1:5432 usuario@IP_DA_VPS
```

- **Como funciona:** a API conecta em `127.0.0.1:15432` no PC, e a conexão chega ao PostgreSQL como uma conexão local da VPS. Por isso as linhas do `pg_hba.conf` liberam somente `127.0.0.1/32`.
- **Porta na VPS:** se a porta do PostgreSQL não for `5432`, ajuste o segundo número.
- **Autenticação:** use uma chave SSH; o túnel não guarda senhas.

Para não repetir os parâmetros, crie uma entrada no `~/.ssh/config`:

```
Host lojax-db
  HostName IP_DA_VPS
  User usuario
  LocalForward 127.0.0.1:15432 127.0.0.1:5432
  ServerAliveInterval 30
  ExitOnForwardFailure yes
```

Com ela, o túnel abre com `ssh -N lojax-db`.

## Comandos

Execute na pasta `api/`, nesta ordem:

| Comando | Altera o banco? | O que faz |
| --- | --- | --- |
| `npm install` | Não | Instala as dependências |
| `npm run test:unit` | Não | Testes sem banco (contrato de permissões com o front) |
| `npm run db:verificar` | Não | Confere banco, marcador e usuário; tenta conectar nos outros bancos e espera recusa |
| `npm run migrate -- --verificar` | Não | Lista as migrações pendentes do banco de desenvolvimento |
| `npm run migrate` | Sim, só `lojax_dev` | Aplica as migrações pendentes |
| `npm run company:create` | Sim, só `lojax_dev` | Processo interno: cria empresa, loja e proprietário. A senha é digitada sem eco |
| `npm test` | Sim, só `lojax_test` | Aplica as migrações no banco de testes, limpa as tabelas dele e roda todos os testes |
| `npm run dev` | Não, além de sessões | Sobe a API em `http://127.0.0.1:3333` |

Todo comando que grava algo confere, antes de qualquer gravação:
- **o nome do banco;**
- **o marcador gravado pelo script de preparação:** `lojax:desenvolvimento` ou `lojax:testes-descartavel`;
- **o usuário conectado.**

A limpeza dos testes exige o marcador `lojax:testes-descartavel`. Nenhum comando apaga ou recria bancos.

## Rotas do marco 1

| Rota | Exige | Resposta |
| --- | --- | --- |
| `POST /api/admin/auth/login` | Origem do painel | Cookie de sessão |
| `POST /api/admin/auth/logout` | Origem do painel | Encerra a sessão |
| `GET /api/admin/auth/me` | Sessão | Usuário, permissões, empresa e loja |
| `GET /api/admin/loja` | `configuracoes: ver` | Loja da empresa da sessão |
| `GET /api/health` | Nada | Verifica a conexão com o banco |

## Como a empresa é identificada

- **No login:** o usuário é encontrado pelo e-mail, que é único em toda a plataforma, por meio da função `lojax.auth_find_login`. A API confere a senha (argon2id) e cria a sessão com `lojax.auth_create_session`, que copia o `company_id` do cadastro do usuário.
- **Nas demais requisições:** o cookie é resolvido por `lojax.auth_resolve_session`. A API então define `app.company_id` na transação, e as políticas RLS passam a valer para leitura, criação e alteração.
- **Nenhuma rota aceita `company_id` vindo do front.**
- **A API não lê dados de login diretamente:** ela não tem permissão sobre `password_hash` nem sobre a tabela `sessions`. As funções de login pertencem ao usuário `lojax_<env>_auth`, que não pode fazer login e só tem os privilégios necessários.

## Estrutura

```
migrations/0001_empresas_usuarios_sessoes.sql   tabelas, RLS, funções de login e privilégios
src/config.ts              endereços e banco a partir do .env; URL da loja montada em tempo de execução
src/db.ts                  pools e withCompany (transação com a empresa definida)
src/database-guard.ts      confere banco, marcador e usuário antes de gravar
src/migrations.ts          executor de migrações (checksum, trava, uma transação por arquivo)
src/auth/                  senha, token, sessão, permissões, limite de tentativas e rotas
src/store/routes.ts        loja da empresa da sessão
src/companies/             criação interna de empresa
scripts/                   migrate, company:create e db:verificar
tests/                     isolamento (como usuário app), login, sessão e permissões
```
