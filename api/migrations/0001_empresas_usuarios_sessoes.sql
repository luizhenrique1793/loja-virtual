-- Marco 1: empresas, lojas, domínios, usuários, sessões e isolamento entre empresas.
--
-- Executada pelo usuário owner do banco (lojax_<env>_owner). O executor de migrações substitui
-- {{app_role}} e {{auth_role}} pelos nomes reais, já entre aspas: lojax_<env>_app e lojax_<env>_auth.
--
-- Isolamento: cada tabela de negócio tem company_id e uma política RLS para leitura, criação e alteração.
-- A empresa da transação vem de set_config('app.company_id', ..., true), definida pela API a partir da
-- sessão (painel) ou do domínio (loja pública, em marco futuro). FORCE ROW LEVEL SECURITY vale também
-- para o dono das tabelas.

-- Funções novas não ficam executáveis por PUBLIC.
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- Empresa da transação atual. NULL quando não definida (leituras voltam vazias e gravações falham).
CREATE FUNCTION lojax.current_company_id() RETURNS uuid
LANGUAGE sql STABLE PARALLEL SAFE
AS $$ SELECT nullif(pg_catalog.current_setting('app.company_id', true), '')::uuid $$;

-- Empresas ------------------------------------------------------------------------------------------
CREATE TABLE lojax.companies (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  legal_name  text CHECK (legal_name IS NULL OR length(legal_name) <= 160),
  document    text CHECK (document IS NULL OR document ~ '^([0-9]{11}|[0-9]{14})$'),
  status      text NOT NULL DEFAULT 'ativa' CHECK (status IN ('ativa', 'suspensa')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Loja (uma por empresa na primeira versão) -----------------------------------------------------------
-- slug é apenas o rótulo do subdomínio. O endereço completo é montado pela configuração
-- (STORE_BASE_DOMAIN) e nunca é gravado.
CREATE TABLE lojax.stores (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL DEFAULT lojax.current_company_id() REFERENCES lojax.companies (id),
  slug        text NOT NULL,
  name        text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  status      text NOT NULL DEFAULT 'ativa' CHECK (status IN ('ativa', 'inativa')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT stores_one_per_company UNIQUE (company_id),
  CONSTRAINT stores_company_id_id UNIQUE (company_id, id),
  CONSTRAINT stores_slug_unique UNIQUE (slug),
  CONSTRAINT stores_slug_format CHECK (slug ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'),
  CONSTRAINT stores_slug_reserved CHECK (slug NOT IN (
    'painel', 'api', 'www', 'admin', 'app', 'static', 'assets', 'cdn', 'mail', 'smtp', 'status',
    'suporte', 'ajuda', 'docs', 'blog', 'loja', 'lojas', 'conta', 'login', 'auth', 'dev', 'teste', 'test'
  ))
);

-- Domínios próprios (uso futuro). Hostname único em toda a plataforma.
CREATE TABLE lojax.store_domains (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   uuid NOT NULL DEFAULT lojax.current_company_id() REFERENCES lojax.companies (id),
  hostname     text NOT NULL,
  verified_at  timestamptz,
  is_primary   boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT store_domains_hostname_unique UNIQUE (hostname),
  CONSTRAINT store_domains_hostname_format CHECK (
    length(hostname) <= 253
    AND hostname = lower(hostname)
    AND hostname ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'
  )
);
CREATE UNIQUE INDEX store_domains_one_primary ON lojax.store_domains (company_id) WHERE is_primary;

-- Usuários do painel ----------------------------------------------------------------------------------
-- Cada usuário pertence a uma empresa. O e-mail é único em toda a plataforma: é assim que o login
-- encontra o usuário antes de existir uma sessão.
CREATE TABLE lojax.users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      uuid NOT NULL DEFAULT lojax.current_company_id() REFERENCES lojax.companies (id),
  email           text NOT NULL,
  name            text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  password_hash   text,
  role            text NOT NULL CHECK (role IN ('proprietario', 'administrador', 'estoque', 'atendimento', 'personalizado')),
  permissions     jsonb,
  status          text NOT NULL DEFAULT 'convidado' CHECK (status IN ('ativo', 'convidado', 'inativo')),
  last_access_at  timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_company_id_id UNIQUE (company_id, id),
  CONSTRAINT users_email_unique UNIQUE (email),
  CONSTRAINT users_email_normalized CHECK (
    length(email) <= 254 AND email = lower(btrim(email)) AND email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  CONSTRAINT users_custom_permissions CHECK ((role = 'personalizado') = (permissions IS NOT NULL)),
  CONSTRAINT users_permissions_object CHECK (permissions IS NULL OR jsonb_typeof(permissions) = 'object'),
  CONSTRAINT users_active_has_password CHECK (status <> 'ativo' OR password_hash IS NOT NULL),
  CONSTRAINT users_owner_active CHECK (role <> 'proprietario' OR status = 'ativo')
);
CREATE UNIQUE INDEX users_one_owner_per_company ON lojax.users (company_id) WHERE role = 'proprietario';

-- Sessões do painel -----------------------------------------------------------------------------------
-- Guarda apenas o hash SHA-256 do token do cookie. company_id é copiado do usuário na criação.
CREATE TABLE lojax.sessions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash    bytea NOT NULL CHECK (length(token_hash) = 32),
  company_id    uuid NOT NULL,
  user_id       uuid NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at    timestamptz,
  ip            inet,
  user_agent    text CHECK (user_agent IS NULL OR length(user_agent) <= 512),
  CONSTRAINT sessions_token_unique UNIQUE (token_hash),
  CONSTRAINT sessions_user_fk FOREIGN KEY (company_id, user_id) REFERENCES lojax.users (company_id, id),
  CONSTRAINT sessions_expiry CHECK (expires_at > created_at)
);
CREATE INDEX sessions_user ON lojax.sessions (company_id, user_id);

-- Isolamento entre empresas (RLS) ---------------------------------------------------------------------
-- USING filtra o que pode ser lido, alterado ou removido; WITH CHECK recusa gravar linha de outra
-- empresa, inclusive mudar o company_id de uma linha existente.
ALTER TABLE lojax.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE lojax.companies FORCE ROW LEVEL SECURITY;
CREATE POLICY company_isolation ON lojax.companies FOR ALL
  USING (id = lojax.current_company_id())
  WITH CHECK (id = lojax.current_company_id());

ALTER TABLE lojax.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE lojax.stores FORCE ROW LEVEL SECURITY;
CREATE POLICY company_isolation ON lojax.stores FOR ALL
  USING (company_id = lojax.current_company_id())
  WITH CHECK (company_id = lojax.current_company_id());

ALTER TABLE lojax.store_domains ENABLE ROW LEVEL SECURITY;
ALTER TABLE lojax.store_domains FORCE ROW LEVEL SECURITY;
CREATE POLICY company_isolation ON lojax.store_domains FOR ALL
  USING (company_id = lojax.current_company_id())
  WITH CHECK (company_id = lojax.current_company_id());

ALTER TABLE lojax.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE lojax.users FORCE ROW LEVEL SECURITY;
CREATE POLICY company_isolation ON lojax.users FOR ALL
  USING (company_id = lojax.current_company_id())
  WITH CHECK (company_id = lojax.current_company_id());

ALTER TABLE lojax.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE lojax.sessions FORCE ROW LEVEL SECURITY;
CREATE POLICY company_isolation ON lojax.sessions FOR ALL
  USING (company_id = lojax.current_company_id())
  WITH CHECK (company_id = lojax.current_company_id());

-- Acesso do usuário auth (dono das funções de login), sem empresa definida e restrito ao necessário.
CREATE POLICY auth_lookup ON lojax.companies FOR SELECT TO {{auth_role}} USING (true);
CREATE POLICY auth_lookup ON lojax.users FOR SELECT TO {{auth_role}} USING (true);
CREATE POLICY auth_touch ON lojax.users FOR UPDATE TO {{auth_role}} USING (true) WITH CHECK (true);
CREATE POLICY auth_sessions ON lojax.sessions FOR ALL TO {{auth_role}} USING (true) WITH CHECK (true);

GRANT USAGE ON SCHEMA lojax TO {{auth_role}};
GRANT EXECUTE ON FUNCTION lojax.current_company_id() TO {{auth_role}};
GRANT SELECT (id, status) ON lojax.companies TO {{auth_role}};
GRANT SELECT (id, company_id, email, name, password_hash, role, permissions, status) ON lojax.users TO {{auth_role}};
GRANT UPDATE (last_access_at) ON lojax.users TO {{auth_role}};
GRANT SELECT, INSERT, UPDATE ON lojax.sessions TO {{auth_role}};

-- Funções de login e sessão ---------------------------------------------------------------------------
-- Únicos caminhos sem empresa definida. A API só pode executá-las; não lê users nem sessions diretamente
-- para autenticar.

-- Localiza o usuário pelo e-mail para conferir a senha na API (argon2id).
CREATE FUNCTION lojax.auth_find_login(p_email text)
RETURNS TABLE (user_id uuid, company_id uuid, password_hash text, user_status text, company_status text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT u.id, u.company_id, u.password_hash, u.status, c.status
  FROM lojax.users u
  JOIN lojax.companies c ON c.id = u.company_id
  WHERE u.email = lower(btrim(p_email))
$$;

-- Cria a sessão depois que a API validou a senha. A empresa vem do usuário, nunca da requisição.
CREATE FUNCTION lojax.auth_create_session(
  p_user_id uuid, p_token_hash bytea, p_ttl interval, p_ip inet, p_user_agent text
)
RETURNS TABLE (session_id uuid, company_id uuid, expires_at timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_company uuid;
  v_session uuid;
  v_expires timestamptz;
BEGIN
  IF p_ttl IS NULL OR p_ttl < interval '5 minutes' OR p_ttl > interval '30 days' THEN
    RAISE EXCEPTION 'duração de sessão inválida' USING ERRCODE = '22023';
  END IF;

  SELECT u.company_id INTO v_company
  FROM lojax.users u
  JOIN lojax.companies c ON c.id = u.company_id
  WHERE u.id = p_user_id AND u.status = 'ativo' AND u.password_hash IS NOT NULL AND c.status = 'ativa';

  IF v_company IS NULL THEN
    RAISE EXCEPTION 'usuário sem acesso' USING ERRCODE = '28000';
  END IF;

  UPDATE lojax.users u SET last_access_at = now() WHERE u.id = p_user_id;

  INSERT INTO lojax.sessions AS s (token_hash, company_id, user_id, expires_at, ip, user_agent)
  VALUES (p_token_hash, v_company, p_user_id, now() + p_ttl, p_ip, left(p_user_agent, 512))
  RETURNING s.id, s.expires_at INTO v_session, v_expires;

  RETURN QUERY SELECT v_session, v_company, v_expires;
END
$$;

-- Resolve o cookie em usuário e empresa. Só devolve sessão válida de usuário e empresa ativos.
CREATE FUNCTION lojax.auth_resolve_session(p_token_hash bytea)
RETURNS TABLE (
  session_id uuid, user_id uuid, company_id uuid, user_name text, user_email text,
  user_role text, user_permissions jsonb, expires_at timestamptz
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  -- Registra atividade no máximo a cada 5 minutos para não gravar a cada requisição.
  UPDATE lojax.sessions s SET last_seen_at = now()
  WHERE s.token_hash = p_token_hash AND s.revoked_at IS NULL AND s.expires_at > now()
    AND s.last_seen_at < now() - interval '5 minutes';

  RETURN QUERY
  SELECT s.id, u.id, s.company_id, u.name, u.email, u.role, u.permissions, s.expires_at
  FROM lojax.sessions s
  JOIN lojax.users u ON u.id = s.user_id AND u.company_id = s.company_id
  JOIN lojax.companies c ON c.id = s.company_id
  WHERE s.token_hash = p_token_hash
    AND s.revoked_at IS NULL
    AND s.expires_at > now()
    AND u.status = 'ativo'
    AND c.status = 'ativa';
END
$$;

-- Encerra a sessão (logout).
CREATE FUNCTION lojax.auth_revoke_session(p_token_hash bytea)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  UPDATE lojax.sessions s SET revoked_at = now()
  WHERE s.token_hash = p_token_hash AND s.revoked_at IS NULL;
  RETURN FOUND;
END
$$;

-- As funções passam a pertencer ao usuário auth (sem login), que só tem os privilégios acima.
-- CREATE no esquema é exigido apenas durante a troca de dono e é retirado logo depois.
GRANT CREATE ON SCHEMA lojax TO {{auth_role}};
ALTER FUNCTION lojax.auth_find_login(text) OWNER TO {{auth_role}};
ALTER FUNCTION lojax.auth_create_session(uuid, bytea, interval, inet, text) OWNER TO {{auth_role}};
ALTER FUNCTION lojax.auth_resolve_session(bytea) OWNER TO {{auth_role}};
ALTER FUNCTION lojax.auth_revoke_session(bytea) OWNER TO {{auth_role}};
REVOKE CREATE ON SCHEMA lojax FROM {{auth_role}};

REVOKE ALL ON FUNCTION lojax.auth_find_login(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION lojax.auth_create_session(uuid, bytea, interval, inet, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION lojax.auth_resolve_session(bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION lojax.auth_revoke_session(bytea) FROM PUBLIC;

-- Privilégios do usuário da API -----------------------------------------------------------------------
-- Leitura, criação e alteração passam pela política RLS. Não há DELETE. A API nunca lê password_hash
-- nem a tabela de sessões.
GRANT USAGE ON SCHEMA lojax TO {{app_role}};
GRANT EXECUTE ON FUNCTION lojax.current_company_id() TO {{app_role}};
GRANT EXECUTE ON FUNCTION lojax.auth_find_login(text) TO {{app_role}};
GRANT EXECUTE ON FUNCTION lojax.auth_create_session(uuid, bytea, interval, inet, text) TO {{app_role}};
GRANT EXECUTE ON FUNCTION lojax.auth_resolve_session(bytea) TO {{app_role}};
GRANT EXECUTE ON FUNCTION lojax.auth_revoke_session(bytea) TO {{app_role}};

GRANT SELECT (id, name, legal_name, document, status, created_at, updated_at) ON lojax.companies TO {{app_role}};
GRANT UPDATE (name, legal_name, document, updated_at) ON lojax.companies TO {{app_role}};

GRANT SELECT, INSERT, UPDATE ON lojax.stores TO {{app_role}};
GRANT SELECT, INSERT, UPDATE ON lojax.store_domains TO {{app_role}};

GRANT SELECT (id, company_id, email, name, role, permissions, status, last_access_at, created_at, updated_at)
  ON lojax.users TO {{app_role}};
GRANT INSERT (company_id, email, name, role, permissions, status) ON lojax.users TO {{app_role}};
GRANT UPDATE (name, role, permissions, status, updated_at) ON lojax.users TO {{app_role}};
