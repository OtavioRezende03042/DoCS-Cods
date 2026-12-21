# Vencimentos de Veiculos

Aplicativo PWA compartilhado para controlar documentos e vencimentos de veiculos. O frontend e publicado como arquivos estaticos no GitHub Pages; autenticacao, banco de dados, anexos e notificacoes usam Supabase. Nenhum servidor Node ou Fly.io/Render e necessario para o uso normal.

## Publicar no GitHub Pages

1. No Supabase, copie a **Project URL** e a chave publica **publishable** (ou `anon` legada). Nunca use `service_role` no site.
2. No GitHub, abra **Settings > Secrets and variables > Actions > New repository secret** e crie:
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`
3. Abra **Settings > Pages** e selecione **GitHub Actions** como origem.
4. Envie as alteracoes para `main` ou execute manualmente o workflow **Publicar Vencimentos no GitHub Pages** em **Actions**.
5. No Supabase, em **Authentication > URL Configuration**, defina o endereco do Pages como Site URL e adicione o endereco do app em Redirect URLs.

O endereco do app para este repositorio e `https://otaviorezende03042.github.io/DoCS-Cods/`.

## Preparar o Supabase

1. No SQL Editor do projeto, execute `supabase/migration-app.sql`. Execute novamente depois de atualizar o repositorio para aplicar as politicas de seguranca e limites de anexos mais recentes.
2. Crie ou confirme as contas em **Authentication > Users**. Cada conta precisa de uma linha correspondente em `public.user_profiles`. Exemplo para adicionar uma pessoa como editora (substitua o e-mail e o nome):

   ```sql
   insert into public.user_profiles (id, nome, role, ativo)
   select id, 'Nome da pessoa', 'editor', true
   from auth.users
   where lower(email) = lower('pessoa@exemplo.com')
   on conflict (id) do update
   set nome = excluded.nome, role = excluded.role, ativo = true;
   ```

   Mantenha somente a conta responsavel com `role = 'admin'`. As contas ativas compartilham os mesmos veiculos e documentos.

### Avisos push agendados

O site permite ativar avisos em cada aparelho. Para que os avisos automaticos sejam enviados sem manter um computador ligado:

1. Instale e autentique o Supabase CLI, e gere chaves VAPID com `npx web-push generate-vapid-keys`.
2. Publique a Edge Function e configure os segredos no ambiente seguro do Supabase:

   ```powershell
   supabase functions deploy send-notifications --project-ref SEU_PROJECT_REF
   supabase secrets set VAPID_PUBLIC_KEY="..." VAPID_PRIVATE_KEY="..." VAPID_SUBJECT="mailto:seu-email@exemplo.com" --project-ref SEU_PROJECT_REF
   ```

   A chave privada VAPID e a `service_role` nunca devem ser colocadas no frontend, nos secrets do workflow do Pages ou em arquivos versionados.
   Salve tambem a chave publica VAPID no banco para que cada aparelho possa criar sua assinatura:

   ```sql
   insert into public.settings (chave, valor)
   values ('vapid_public_key', 'COLE_A_CHAVE_PUBLICA_VAPID')
   on conflict (chave) do update set valor = excluded.valor;
   ```

   A chave publica pode ser compartilhada; nao use a chave privada nesse SQL.
3. No Supabase Vault, salve dois segredos chamados `project_url` (URL do projeto) e `secret_key` (chave `service_role`). Nao compartilhe essa chave.
4. Execute `supabase/schedule-notifications.sql` no SQL Editor. Ele agenda as execucoes para 08:00, 12:00 e 17:00 no horario de Brasilia (11:00, 15:00 e 20:00 UTC).
5. A conta administradora pode ajustar os marcos padrao e executar os avisos manualmente em **Configuracoes**. O horario automatico e definido pelo agendamento SQL.

O plano gratuito do Supabase pode pausar projetos inativos e tem limites de uso sujeitos a mudanca. Verifique o status e os limites atuais no painel do projeto.

## Migrar dados da instalacao Node/SQLite existente

O script `npm run migrar:supabase` importa os dados locais e exige acesso administrativo ao projeto. Configure `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DATA_DIR` e ao menos `SUPABASE_EMAIL_1` apenas no ambiente local seguro. A chave `service_role` nao deve ser enviada ao GitHub. Faca um backup do banco SQLite e da pasta `data/anexos` antes da migracao; nao apague a instalacao antiga ate conferir veiculos, prazos e anexos no Supabase. O script deve ser executado apenas uma vez, pois a importacao de documentos e anexos nao e idempotente.

## Desenvolvimento e testes

Requisitos: Node.js 20 ou mais novo.

```powershell
npm ci
npm test
```

O frontend hospedado no Pages precisa da configuracao gerada pelo workflow e nao usa `npm start` para operar.
