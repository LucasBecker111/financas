# Finanças

App de finanças pessoais (uso próprio). Next.js 16 + Supabase. Regras de negócio no [CLAUDE.md](CLAUDE.md).

## Configurar o Supabase (uma vez)

1. Crie um projeto em [supabase.com](https://supabase.com).
2. **SQL Editor** → cole e rode, **nesta ordem**, cada arquivo de `supabase/migrations/`:
   1. `20261212000000_esquema_inicial.sql`
   2. `20261212000100_fatura_e_pagamento.sql`
   3. `20261212000200_pluggy.sql`
   4. `20261213000000_permissoes.sql`
   5. `20261214000000_categorias_e_orcamentos.sql`
   6. `20261214000100_pagamento_e_meta.sql`
   7. `20261219000000_categoria_fixa.sql`
   8. `20261219000100_cartao_adicional.sql`
   9. `20261220000000_patrimonio.sql`

   Quando aparecerem arquivos novos nessa pasta, rode só os novos, também em ordem.
3. **Authentication → Users → Add user**: crie o seu usuário (e-mail e senha).
4. **Authentication → Sign In / Providers**: desligue **Allow new users to sign up**, para ninguém mais criar conta.
5. **Project Settings → API**: copie a *Project URL* e a *publishable key* (ou *anon key*).
6. Na pasta do projeto, copie `.env.example` para `.env.local` e cole os dois valores.
   O `.env.local` é ignorado pelo Git — nunca vai para o GitHub.

## Conectar bancos (Pluggy / Meu Pluggy, gratuito para uso pessoal)

1. Em [meu.pluggy.ai](https://meu.pluggy.ai), crie a conta e conecte cada banco (até 5).
2. No Meu Pluggy, abra **Acesso à API** (acesso pessoal, gratuito para os seus próprios dados), crie o acesso e **marque cada banco** que o app deve ler. Bancos novos não entram sozinhos: marque-os depois.
3. Copie o **Client ID** e o **Client Secret** para o `.env.local` (`PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`). O secret aparece uma vez só; se perder, gere outro lá.
4. Em **Conexões na API**, copie o **itemId** de cada banco e cole em **Conexões → Colar o itemId à mão** no app; depois **Sincronizar agora**.

O Meu Pluggy atualiza os dados a cada 24 h; use **Sincronizar agora** para trazer o que mudou. O acesso pessoal não vence. Evite reconectar o mesmo banco várias vezes: o Open Finance limita a 4 buscas de histórico por mês.

## Rodar

```powershell
npm install
npm run dev
```

Abra http://localhost:3000 e entre com o usuário criado no passo 3.

## Publicar na internet (Vercel)

O banco já fica na nuvem (Supabase); falta hospedar o site. A [Vercel](https://vercel.com) (plano Hobby, gratuito para uso pessoal) publica direto do GitHub e atualiza sozinha a cada `git push` na `main`.

1. **Crie a conta** em vercel.com com **Continue with GitHub** e autorize o acesso ao repositório `financas` (pode ser só ele).
2. **Add New… → Project → Import** `financas`. O framework (Next.js) é detectado sozinho; não mude os comandos.
3. Antes de clicar em Deploy, abra **Environment Variables** e cadastre as 4 variáveis, com os mesmos valores do seu `.env.local` (copie e cole você mesmo):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `PLUGGY_CLIENT_ID`
   - `PLUGGY_CLIENT_SECRET`
4. **Deploy**. No fim aparece o endereço (ex.: `financas-xxxx.vercel.app`).
5. **No Supabase:**
   - **Authentication → Sign In / Providers**: confira que **Allow new users to sign up** está **desligado**. Importante: a chave pública vai para o navegador; com o cadastro aberto, qualquer pessoa que achar o endereço criaria uma conta (não veria seus dados, mas usaria a sincronização com as suas credenciais do Pluggy).
   - **Authentication → URL Configuration**: em **Site URL**, coloque o endereço da Vercel.
6. Abra o endereço, entre com seu e-mail e senha, e teste **Sincronizar agora** em Conexões (pode levar até 1–2 min; a página Conexões tem até 5 min).

Dicas: use uma senha forte (o site fica aberto na internet). Trocou um valor do `.env.local`? Troque também na Vercel (**Settings → Environment Variables**) e faça **Redeploy**. Domínio próprio: **Settings → Domains**.

## Outros comandos

- `npm test` — testes das regras de fatura, do banco (com PGlite) e da segurança por linha
- `npm run lint` — verificação de código
- `npm run build` — build de produção
