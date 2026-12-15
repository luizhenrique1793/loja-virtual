-- Lojax — verificação do ambiente (somente leitura)
--
-- Execute na VPS:
--   sudo -u postgres psql -X -f 01-verificar-ambiente.sql
--
-- Nada é criado, alterado ou apagado: a sessão inteira fica em modo somente leitura.

\set ON_ERROR_STOP on
SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY;

\echo '== 1. Versão e configuração do servidor =='
SELECT version();
SELECT name, setting
FROM pg_settings
WHERE name IN ('server_version', 'port', 'listen_addresses', 'ssl', 'password_encryption',
               'max_connections', 'hba_file', 'data_directory')
ORDER BY name;

\echo '== 2. Conexões em uso agora (para dimensionar os limites do projeto) =='
SELECT count(*) AS conexoes_em_uso,
       current_setting('max_connections')::int AS max_connections
FROM pg_stat_activity;

\echo '== 3. Os nomes propostos estão livres? (ja_existe deve ser false em todas as linhas) =='
SELECT proposto.nome, proposto.tipo,
       CASE proposto.tipo
         WHEN 'banco'   THEN EXISTS (SELECT 1 FROM pg_database WHERE datname = proposto.nome)
         WHEN 'usuário' THEN EXISTS (SELECT 1 FROM pg_roles    WHERE rolname = proposto.nome)
       END AS ja_existe
FROM (VALUES
  ('lojax_dev',        'banco'),
  ('lojax_test',       'banco'),
  ('lojax_dev_owner',  'usuário'),
  ('lojax_dev_app',    'usuário'),
  ('lojax_dev_auth',   'usuário'),
  ('lojax_test_owner', 'usuário'),
  ('lojax_test_app',   'usuário'),
  ('lojax_test_auth',  'usuário')
) AS proposto(nome, tipo)
ORDER BY proposto.tipo, proposto.nome;

\echo '== 4. Qualquer banco ou usuário que já comece com "lojax" =='
SELECT 'banco' AS tipo, datname AS nome FROM pg_database WHERE datname LIKE 'lojax%'
UNION ALL
SELECT 'usuário', rolname FROM pg_roles WHERE rolname LIKE 'lojax%'
ORDER BY 1, 2;

\echo '== 5. Bancos existentes e se qualquer usuário (PUBLIC) pode se conectar a eles =='
\echo '   Informativo: mostra quais bancos aceitariam conexão de um usuário novo antes do pg_hba.'
SELECT datname AS banco,
       pg_encoding_to_char(encoding) AS codificacao,
       datcollate AS collate,
       datctype AS ctype,
       has_database_privilege('public', datname, 'CONNECT') AS public_pode_conectar
FROM pg_database
WHERE NOT datistemplate
ORDER BY datname;

\echo '== 6. Codificação e localidade do template0 (base dos bancos novos) =='
SELECT datname, pg_encoding_to_char(encoding) AS codificacao, datcollate, datctype
FROM pg_database
WHERE datname = 'template0';

\echo '== 7. Regras atuais do pg_hba.conf (para posicionar as linhas do projeto) =='
SELECT line_number, type, database, user_name, address, netmask, auth_method, error
FROM pg_hba_file_rules
ORDER BY line_number;
