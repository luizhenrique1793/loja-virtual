# Bancos do Lojax na VPS

Procedimento para criar os bancos `lojax_dev` e `lojax_test` na instância PostgreSQL que já existe, sem alterar os bancos e os usuários dos outros sistemas. Execute cada passo na VPS, na ordem. Nenhum passo apaga dados.

| Arquivo | Altera algo? | Função |
| --- | --- | --- |
| `01-verificar-ambiente.sql` | Não | Versão, configuração, nomes livres, bancos e regras do `pg_hba.conf` atuais |
| `02-preparar-banco.sql` | Cria apenas os objetos `lojax_*` | Banco, usuários, senhas (digitadas no terminal) e esquema |
| `03-verificar-isolamento.sql` | Não | Atributos, participações, dono, marcador e regras de acesso |
| `04-objetos-publicos.sql` | Não | O que um usuário novo enxergaria em cada banco existente |

## 1. Copiar os arquivos para a VPS

No PC, a partir da pasta do projeto:

```sh
scp -r infra/postgres usuario@IP_DA_VPS:~/lojax-postgres
```

## 2. Verificar o ambiente (somente leitura)

Na VPS:

```sh
cd ~/lojax-postgres
psql --version
sudo ss -ltnp | grep -E 'postgres|5432'
sudo -u postgres psql -X -f 01-verificar-ambiente.sql
```

Confira:

- **Versão:** é preciso o PostgreSQL 14 ou superior.
- **Item 3:** todos os nomes precisam estar com `ja_existe = false`. Se algum já existir, pare e escolha outro prefixo antes de continuar.
- **`listen_addresses` e saída do `ss`:** mostram se o PostgreSQL escuta apenas em `127.0.0.1` ou também na rede. O túnel SSH funciona nos dois casos. Não é preciso mudar isso agora, porque os outros sistemas podem depender dessa configuração.
- **`password_encryption`:** deve ser `scram-sha-256`.
- **Item 6:** se o `template0` não usar UTF-8, ajuste o `CREATE DATABASE` no passo 3, como indica o comentário no script.
- **PostgreSQL em Docker:** se o `ss` mostrar `docker-proxy` em vez de `postgres`, a instância roda em contêiner. Avise antes de seguir, porque o endereço do túnel muda.

## 3. Criar os bancos

Gere duas senhas longas por ambiente sem colá-las em lugar nenhum além do terminal e do arquivo `api/.env` do PC. Por exemplo, na VPS:

```sh
openssl rand -hex 24
```

Execute uma vez para cada ambiente. O script pede as senhas de `owner` e `app` e não as exibe:

```sh
sudo -u postgres psql -X -v ON_ERROR_STOP=1 -v env=dev  -f 02-preparar-banco.sql
sudo -u postgres psql -X -v ON_ERROR_STOP=1 -v env=test -f 02-preparar-banco.sql
```

O script para antes de criar qualquer coisa se o banco ou algum usuário já existir.

O banco de testes recebe o marcador `lojax:testes-descartavel`. Os testes automatizados só limpam as tabelas de um banco que tenha esse marcador. Eles nunca apagam nem recriam o banco.

## 4. Restringir o acesso no `pg_hba.conf`

Esta é a barreira que impede os usuários `lojax_*` de entrarem nos outros bancos. As linhas citam apenas os usuários do projeto, então nenhuma conexão existente muda.

1. **Localizar o arquivo e fazer cópia de segurança.** O caminho aparece em `hba_file` no passo 2.

   ```sh
   sudo cp /caminho/pg_hba.conf /caminho/pg_hba.conf.antes-lojax
   ```

2. **Inserir as linhas abaixo no início do arquivo, antes de qualquer regra existente.** O PostgreSQL usa a primeira regra que corresponder. Por isso as linhas `reject` precisam vir antes das regras genéricas `all all`.

   ```
   # lojax — bancos do projeto, somente pelo túnel SSH (conexão local na VPS)
   host    lojax_dev    lojax_dev_owner,lojax_dev_app     127.0.0.1/32   scram-sha-256
   host    lojax_test   lojax_test_owner,lojax_test_app   127.0.0.1/32   scram-sha-256
   # lojax — qualquer outro banco ou origem é recusado para os usuários do projeto
   host    all   lojax_dev_owner,lojax_dev_app,lojax_test_owner,lojax_test_app   all   reject
   local   all   lojax_dev_owner,lojax_dev_app,lojax_test_owner,lojax_test_app         reject
   ```

3. **Conferir se não há erro de sintaxe antes de recarregar.** Esperado: nenhuma linha.

   ```sh
   sudo -u postgres psql -X -c "SELECT line_number, error FROM pg_hba_file_rules WHERE error IS NOT NULL;"
   ```

4. **Recarregar a configuração.** O reload não derruba as conexões existentes.

   ```sh
   sudo -u postgres psql -X -c "SELECT pg_reload_conf();"
   ```

## 5. Verificar o isolamento (somente leitura)

```sh
sudo -u postgres psql -X -f 03-verificar-isolamento.sql
```

Para cada banco dos outros sistemas, liste o que estaria aberto ao `PUBLIC`:

```sh
for db in $(sudo -u postgres psql -XAt -c "SELECT datname FROM pg_database WHERE NOT datistemplate AND datallowconn AND datname NOT LIKE 'lojax\_%'"); do
  sudo -u postgres psql -X -d "$db" -f 04-objetos-publicos.sql
done
```

Por fim, um teste real. Se a regra do passo 4 estiver ativa, a tentativa abaixo deve falhar com `pg_hba.conf rejects connection`. Ela usa a senha de `lojax_dev_app`, digitada quando o psql pedir:

```sh
psql -X "host=127.0.0.1 dbname=postgres user=lojax_dev_app" -c "SELECT 1"
```

Do PC, `npm run db:verificar` (na pasta `api/`) repete essa tentativa para todos os bancos do servidor usando o túnel.

## Desfazer manualmente

Se precisar remover o que o passo 3 criou, execute os comandos abaixo manualmente e revise cada nome antes. Nenhum script do projeto faz isso automaticamente.

```sql
-- conectado como postgres, fora dos bancos lojax_*
DROP DATABASE lojax_test;
DROP ROLE lojax_test_owner;  DROP ROLE lojax_test_app;  DROP ROLE lojax_test_auth;
```

Depois, remova as linhas `lojax` do `pg_hba.conf` e recarregue a configuração.
