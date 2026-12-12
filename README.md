# Finanças

App de finanças pessoais (uso próprio). Next.js 16 + Supabase. Regras de negócio no [CLAUDE.md](CLAUDE.md).

## Configurar o Supabase (uma vez)

1. Crie um projeto em [supabase.com](https://supabase.com).
2. **SQL Editor** → cole e rode, **nesta ordem**, cada arquivo de `supabase/migrations/`:
   1. `20261212000000_esquema_inicial.sql`
   2. `20261212000100_fatura_e_pagamento.sql`

   Quando aparecerem arquivos novos nessa pasta, rode só os novos, também em ordem.
3. **Authentication → Users → Add user**: crie o seu usuário (e-mail e senha).
4. **Authentication → Sign In / Providers**: desligue **Allow new users to sign up**, para ninguém mais criar conta.
5. **Project Settings → API**: copie a *Project URL* e a *publishable key* (ou *anon key*).
6. Na pasta do projeto, copie `.env.example` para `.env.local` e cole os dois valores.
   O `.env.local` é ignorado pelo Git — nunca vai para o GitHub.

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
