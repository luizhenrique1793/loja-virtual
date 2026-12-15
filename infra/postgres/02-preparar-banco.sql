-- Lojax — preparação de um banco do projeto (desenvolvimento ou testes)
--
-- Execute na VPS, uma vez para cada ambiente:
--   sudo -u postgres psql -X -v ON_ERROR_STOP=1 -v env=dev  -f 02-preparar-banco.sql
--   sudo -u postgres psql -X -v ON_ERROR_STOP=1 -v env=test -f 02-preparar-banco.sql
--
-- O que este script faz, e somente isto:
--   * cria o banco lojax_<env> e três usuários próprios: lojax_<env>_owner, lojax_<env>_app e lojax_<env>_auth;
--   * pede as senhas no terminal com \password (nada fica escrito no arquivo nem no histórico);
--   * fecha o novo banco para os demais usuários do servidor e cria o esquema "lojax".
-- Ele não altera nenhum banco, usuário ou configuração existente. Se algum nome já existir, ele para
-- antes de criar qualquer coisa.

\set ON_ERROR_STOP on

-- 1. Ambiente informado e válido -------------------------------------------------------------------
\if :{?env}
\else
  \echo 'ERRO: informe o ambiente com -v env=dev ou -v env=test.'
  DO $$ BEGIN RAISE EXCEPTION 'ambiente não informado'; END $$;
\endif

SELECT :'env' IN ('dev', 'test') AS env_ok, :'env' = 'test' AS is_test \gset
\if :env_ok
\else
  \echo 'ERRO: o ambiente deve ser dev ou test.'
  DO $$ BEGIN RAISE EXCEPTION 'ambiente inválido'; END $$;
\endif

\set db lojax_ :env
\set owner :db _owner
\set app :db _app
\set auth :db _auth

\if :is_test
  \set marker 'lojax:testes-descartavel'
\else
  \set marker 'lojax:desenvolvimento'
\endif

\echo
\echo 'Banco a criar:' :db
\echo 'Usuários a criar:' :owner ',' :app ',' :auth
\echo 'Marcador do banco:' :marker
\echo

-- 2. Nenhum dos nomes pode existir --------------------------------------------------------------------
SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'db')
    OR EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN (:'owner', :'app', :'auth')) AS taken \gset
\if :taken
  \echo 'ERRO: o banco ou algum dos usuários já existe. Nada foi criado.'
  DO $$ BEGIN RAISE EXCEPTION 'nomes já existentes'; END $$;
\endif

-- 3. Usuários -----------------------------------------------------------------------------------------
-- owner: dono do esquema; usado apenas para migrações e pelo processo interno de criação de empresas.
CREATE ROLE :"owner" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT
  CONNECTION LIMIT 5;
-- app: usuário da API. Não é dono de nada e está sujeito ao isolamento entre empresas.
CREATE ROLE :"app" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT
  CONNECTION LIMIT 20;
-- auth: sem login. Dono apenas das funções de login e sessão, com privilégios mínimos.
CREATE ROLE :"auth" NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
-- Permite que as migrações (owner) transfiram as funções de login para o usuário auth.
GRANT :"auth" TO :"owner";

\echo
\echo 'Defina a senha de' :owner '(use uma senha longa e sem espaços; ela não aparece na tela):'
\password :owner
\echo 'Defina a senha de' :app ':'
\password :app

-- 4. Banco --------------------------------------------------------------------------------------------
-- Se o template0 não usar UTF-8 (ver 01-verificar-ambiente.sql), acrescente LOCALE 'C.UTF-8' ou outra
-- localidade UTF-8 disponível no servidor.
CREATE DATABASE :"db" OWNER :"owner" ENCODING 'UTF8' TEMPLATE template0;
COMMENT ON DATABASE :"db" IS :'marker';

-- Somente os usuários do projeto podem se conectar ao novo banco.
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db" TO :"app";

-- Limites que protegem os demais sistemas da VPS.
ALTER ROLE :"app" IN DATABASE :"db" SET statement_timeout = '15s';
ALTER ROLE :"app" IN DATABASE :"db" SET lock_timeout = '5s';
ALTER ROLE :"app" IN DATABASE :"db" SET idle_in_transaction_session_timeout = '60s';
ALTER ROLE :"owner" IN DATABASE :"db" SET statement_timeout = '5min';
ALTER ROLE :"owner" IN DATABASE :"db" SET idle_in_transaction_session_timeout = '5min';

-- 5. Esquema dentro do novo banco ---------------------------------------------------------------------
\connect :db
REVOKE ALL ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA lojax AUTHORIZATION :"owner";

\echo
\echo 'Concluído:' :db 'criado com os usuários' :owner ',' :app 'e' :auth
\echo 'Próximo passo: restringir o pg_hba.conf e rodar 03-verificar-isolamento.sql.'
