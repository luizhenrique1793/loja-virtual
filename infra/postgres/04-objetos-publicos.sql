-- Lojax — o que um usuário novo enxergaria em um banco existente (somente leitura)
--
-- Roda dentro de cada banco de outro sistema. Um usuário recém-criado só herda o que foi concedido ao
-- PUBLIC, então esta lista é exatamente o que lojax_*_app/owner poderiam ler ou criar ali caso o pg_hba
-- permitisse a conexão. Execute com o laço do README (seção 5).

\set ON_ERROR_STOP on
SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY;

SELECT current_database() AS banco;

-- Esquemas em que PUBLIC pode criar objetos (comum em bancos criados antes do PostgreSQL 15).
SELECT 'esquema com CREATE para PUBLIC' AS achado, nspname AS objeto
FROM pg_namespace
WHERE has_schema_privilege('public', oid, 'CREATE')
  AND nspname NOT LIKE 'pg\_%' AND nspname <> 'information_schema'
UNION ALL
-- Tabelas, visões e sequências com qualquer privilégio concedido ao PUBLIC.
SELECT 'tabela/visão com acesso de PUBLIC', n.nspname || '.' || c.relname
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind IN ('r', 'v', 'm', 'p', 'f', 'S')
  AND n.nspname NOT IN ('pg_catalog', 'information_schema')
  AND n.nspname NOT LIKE 'pg\_toast%'
  AND (has_table_privilege('public', c.oid, 'SELECT')
       OR has_table_privilege('public', c.oid, 'INSERT')
       OR has_table_privilege('public', c.oid, 'UPDATE')
       OR has_table_privilege('public', c.oid, 'DELETE'))
UNION ALL
-- Funções SECURITY DEFINER executáveis por PUBLIC (rodam com os privilégios do dono).
SELECT 'função SECURITY DEFINER executável por PUBLIC', n.nspname || '.' || p.proname
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE p.prosecdef
  AND n.nspname NOT IN ('pg_catalog', 'information_schema')
  AND has_function_privilege('public', p.oid, 'EXECUTE')
ORDER BY 1, 2;
