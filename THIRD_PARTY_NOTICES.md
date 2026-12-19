# Código de terceiros

## Securo

- Projeto: Securo — https://github.com/securo-finance/securo
- Licença: GNU Affero General Public License v3.0 (AGPL-3.0) — https://www.gnu.org/licenses/agpl-3.0.html
- Copiado em 13/12/2026, da branch `main`.

Partes da interface deste app foram adaptadas do frontend do Securo (React + Tailwind + shadcn/ui),
traduzidas para Next.js e para os dados deste app:

| Arquivo aqui | Origem no Securo |
|---|---|
| `src/app/globals.css` (cores, raios, fonte, ajustes de base) | `frontend/src/index.css` |
| `src/app/(app)/layout.tsx`, `menu-lateral.tsx`, `navegacao.tsx` (menu lateral, barra superior) | `frontend/src/components/app-layout.tsx` |
| `src/components/comum.tsx` (`Cabecalho`, `CartaoPainel`, `LinkCartao`) | `frontend/src/components/page-header.tsx`, `frontend/src/components/dashboard-widgets.tsx` |
| `src/app/(app)/page.tsx` (visão geral, evolução do saldo, cartões) | `frontend/src/pages/dashboard.tsx`, `frontend/src/components/dashboard-widgets.tsx` |
| `src/app/(app)/grafico-saldo.tsx` (estilo do gráfico) | `frontend/src/pages/dashboard.tsx` |
| `src/components/comum.tsx` (`SeletorDeMes`, `Etiqueta`) | `frontend/src/pages/dashboard.tsx`, `frontend/src/components/mobile-transaction-row.tsx` |
| `src/app/(app)/lancamentos/page.tsx`, `lancamentos/[id]/page.tsx` | `frontend/src/pages/transactions.tsx`, `frontend/src/components/mobile-transaction-row.tsx` |
| `src/app/(app)/faturas/page.tsx`, `faturas/[cartao]/[vencimento]/page.tsx` | `frontend/src/pages/account-detail.tsx`, `frontend/src/pages/transactions.tsx` |
| `src/app/(app)/contas-e-cartoes/page.tsx`, `conexoes/page.tsx` | `frontend/src/pages/accounts.tsx` |
| `src/app/login/page.tsx` | `frontend/src/pages/login.tsx` |
| `src/app/(app)/categorias/page.tsx` | `frontend/src/pages/categories.tsx` |
| `src/app/(app)/orcamento/mes/page.tsx` | `frontend/src/pages/budgets.tsx` |

Este app é de uso pessoal e privado. Pela AGPL-3.0, se ele um dia for distribuído ou oferecido
pela rede a outras pessoas, o código-fonte completo do app deve ser disponibilizado a elas sob a
mesma licença.
