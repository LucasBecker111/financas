# Finanças

App de finanças pessoais (uso próprio). Next.js 16 + Supabase. Regras de negócio no [CLAUDE.md](CLAUDE.md).

## Configurar o Supabase (uma vez)

1. Crie um projeto em [supabase.com](https://supabase.com).
2. **SQL Editor** → cole e rode, **nesta ordem**, cada arquivo de `supabase/migrations/`:
   1. `20261212000000_esquema_inicial.sql`
   2. `20261212000100_fatura_e_pagamento.sql`
   3. `20261212000200_pluggy.sql`
   4. `20261213000000_permissoes.sql`

   Quando aparecerem arquivos novos nessa pasta, rode só os novos, também em ordem.
3. **Authentication → Users → Add user**: crie o seu usuário (e-mail e senha).
4. **Authentication → Sign In / Providers**: desligue **Allow new users to sign up**, para ninguém mais criar conta.
5. **Project Settings → API**: copie a *Project URL* e a *publishable key* (ou *anon key*).
6. Na pasta do projeto, copie `.env.example` para `.env.local` e cole os dois valores.
   O `.env.local` é ignorado pelo Git — nunca vai para o GitHub.

## Conectar bancos (Pluggy / Meu Pluggy, gratuito para uso pessoal)

1. Em [meu.pluggy.ai](https://meu.pluggy.ai), crie a conta e conecte cada banco (até 5).
2. Em [dashboard.pluggy.ai](https://dashboard.pluggy.ai), com a **mesma conta**: Applications → sua aplicação → copie **Client ID** e **Client Secret** para o `.env.local` (`PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`). O secret vence em 180 dias.
3. No app, em **Conexões**, clique em **Conectar banco**: abre a janela oficial do Pluggy no conector **MeuPluggy**; entre com a conta do Meu Pluggy e autorize. O app salva o banco e já sincroniza.
   - Alternativa: no dashboard, **Demo → Connect Account → MeuPluggy**, copie o **itemId** em **Connected Items** e cole no campo da tela Conexões.

O Meu Pluggy atualiza os dados a cada 24 h; use **Sincronizar agora** para trazer o que mudou. A autorização vence em 1 ano (refaça o passo 3). Evite reconectar o mesmo banco várias vezes: o Open Finance limita a 4 buscas de histórico por mês.

## Rodar

```powershell
npm install
npm run dev
```

Abra http://localhost:3000 e entre com o usuário criado no passo 3.

## Outros comandos

- `npm test` — testes das regras de fatura, do banco (com PGlite) e da segurança por linha
- `npm run lint` — verificação de código
- `npm run build` — build de produção
