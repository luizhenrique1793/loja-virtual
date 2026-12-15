-- Lojax — verificação depois da preparação (somente leitura)
--
-- Execute na VPS:
--   sudo -u postgres psql -X -f 03-verificar-isolamento.sql
--
-- Cada consulta indica o resultado esperado. Nada é alterado.

\set ON_ERROR_STOP on
SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY;

\echo '== 1. Atributos dos usuários do projeto =='
\echo '   Esperado: super, cria_banco, cria_usuario, replicacao e ignora_rls = false em todas as linhas;'
\echo '   pode_logar = true para owner e app, false para auth.'
SELECT rolname AS usuario, rolcanlogin AS pode_logar, rolsuper AS super, rolcreatedb AS cria_banco,
       rolcreaterole AS cria_usuario, rolreplication AS replicacao, rolbypassrls AS ignora_rls,
       rolconnlimit AS limite_conexoes, rolpassword IS NOT NULL AS tem_senha
FROM pg_authid
WHERE rolname LIKE 'lojax\_%'
ORDER BY rolname;

\echo '== 2. Participação em outros papéis =='
\echo '   Esperado: apenas lojax_dev_owner -> lojax_dev_auth e lojax_test_owner -> lojax_test_auth.'
SELECT m.rolname AS membro, r.rolname AS papel
FROM pg_auth_members am
JOIN pg_roles r ON r.oid = am.roleid
JOIN pg_roles m ON m.oid = am.member
WHERE m.rolname LIKE 'lojax\_%' OR r.rolname LIKE 'lojax\_%'
ORDER BY 1, 2;

\echo '== 3. Bancos do projeto: dono, marcador e quem pode se conectar =='
\echo '   Esperado: dono lojax_<env>_owner, marcador lojax:..., e acl sem "=c/" (PUBLIC).'
SELECT d.datname AS banco, pg_get_userbyid(d.datdba) AS dono,
       shobj_description(d.oid, 'pg_database') AS marcador, d.datacl AS acl
FROM pg_database d
WHERE d.datname LIKE 'lojax\_%'
ORDER BY d.datname;

\echo '== 4. Bancos de outros sistemas em que os usuários do projeto teriam CONNECT =='
\echo '   O privilégio vem do PUBLIC padrão do PostgreSQL. A barreira efetiva é o pg_hba.conf'
\echo '   (item 5): com as linhas "reject", a conexão é recusada mesmo com o privilégio.'
SELECT d.datname AS banco, r.rolname AS usuario
FROM pg_database d
CROSS JOIN pg_roles r
WHERE NOT d.datistemplate
  AND d.datname NOT LIKE 'lojax\_%'
  AND r.rolname LIKE 'lojax\_%' AND r.rolcanlogin
  AND has_database_privilege(r.oid, d.oid, 'CONNECT')
ORDER BY 1, 2;

\echo '== 5. Regras do pg_hba.conf que citam os usuários do projeto =='
\echo '   Esperado: as linhas "scram-sha-256" só para os bancos lojax_* e as linhas "reject" para "all",'
\echo '   todas com número de linha MENOR que qualquer regra genérica (user_name = {all}).'
SELECT line_number, type, database, user_name, address, auth_method, error
FROM pg_hba_file_rules
WHERE user_name::text LIKE '%lojax\_%' OR user_name = '{all}'
ORDER BY line_number;

\echo '== 6. Erros de sintaxe no pg_hba.conf =='
\echo '   Esperado: nenhuma linha.'
SELECT line_number, error FROM pg_hba_file_rules WHERE error IS NOT NULL;
