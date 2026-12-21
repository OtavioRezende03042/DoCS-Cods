# Vencimentos de Veiculos

Aplicativo de controle de documentos e vencimentos de veículos. Projeto novo em Node.js 20+, Express, SQLite, notificações Web Push e PWA. Não usa build no frontend.

## Executar localmente

Requisitos: Node.js 20 ou mais novo.

```powershell
npm install
Copy-Item .env.example .env
npm start
```

Abra `http://localhost:3000/entrar.html`.

Configure `APP_PASSWORD` e `SESSION_SECRET` no ambiente antes de iniciar. A sessão exige uma chave longa.

## Variáveis de ambiente

| Variável | Uso |
|---|---|
| `APP_PASSWORD` | Senha única do aplicativo |
| `APP_USER_1` | Nome do dono |
| `APP_PASSWORD_2` | Senha da segunda pessoa |
| `APP_USER_2` | Nome da segunda pessoa |
| `APP_PASSWORD_3` | Senha da terceira pessoa |
| `APP_USER_3` | Nome da terceira pessoa |
| `SESSION_SECRET` | Assinatura do cookie de sessão |
| `VAPID_PUBLIC_KEY` | Chave pública das notificações |
| `VAPID_PRIVATE_KEY` | Chave privada das notificações |
| `VAPID_SUBJECT` | Contato em formato `mailto:` |
| `DATA_DIR` | Pasta persistente do banco e backups |
| `TZ` | Deve ser `America/Sao_Paulo` |
| `PORT` | Porta do servidor |
| `SUPABASE_URL` | URL base do projeto Supabase |
| `SUPABASE_ANON_KEY` | Chave pública anon ou publishable |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave administrativa, apenas no ambiente seguro da migração |

## Chaves VAPID

Gere uma vez:

```powershell
npx web-push generate-vapid-keys
```

Preencha as duas chaves somente nas variáveis de ambiente. Nunca publique a chave privada no GitHub.

## Banco e backups

- Banco: `data/app.db`
- Backups: `data/backups/`
- Backup diário às 02:30
- Retenção: últimos 14 backups
- Download manual em Configurações

## Avisos

O agendador roda às 08:00, 12:00 e 17:00 no fuso `America/Sao_Paulo`.

Os marcos padrão são 30, 7 e 0 dias. Eles podem ser alterados em Configurações.

## Categorias de documentos

Os prazos podem ser separados por veículo e por categoria, incluindo laudos, vistoria, plano de manutenção e ART.

Na tela Veículos, o botão Excluir desativa o veículo e arquiva seus prazos ativos.

## Anexos

Na edição de um prazo, é possível enviar PDF, JPG ou PNG. O limite é de 10 MB por arquivo e 5 arquivos por envio.
Os arquivos ficam em `data/anexos/` e só podem ser acessados após login.

## Testes

```powershell
npm test
```

## Docker

```powershell
docker build -t vencimentos-veiculos .
docker run --name vencimentos-veiculos -p 3000:3000 `
  -e APP_PASSWORD="senha-longa" `
  -e SESSION_SECRET="chave-de-sessao-com-pelo-menos-32-caracteres" `
  -e TZ="America/Sao_Paulo" `
  -e DATA_DIR="/app/data" `
  -v ${PWD}/data:/app/data `
  vencimentos-veiculos
```

## Publicar no Render

1. Envie o projeto para o GitHub.
2. No Render, escolha **New > Blueprint**.
3. Selecione o repositório e aceite `render.yaml`.
4. Informe no painel os valores marcados como `sync: false`.
5. Mantenha uma única instância do serviço.
6. Confirme `/saude` com HTTPS.
# DoCS-Cods
