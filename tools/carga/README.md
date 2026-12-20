# Teste de carga e de erros (só no seu computador)

Simula muitas clientes usando o sistema ao mesmo tempo, dados errados, uma empresa tentando ver a outra e o banco caindo.
**Nunca rode contra o site ou a API de produção.** O script se recusa a rodar se a API não for local.

1. Crie um banco vazio no Postgres local (ex.: `nexo_carga`).
2. Suba a API apontando para ele (`ConnectionStrings__DefaultConnection`, `Jwt__Key`, `Jwt__Issuer`, `Jwt__Audience`, `Jwt__ExpiresInMinutes`, `Limites__MaxUsuarios=100000`).
3. `node tools/carga/teste.mjs` (principal) e `node tools/carga/teste2.mjs` (casos extras).
   - `TESTAR_BANCO_FORA=1` desliga e religa o Postgres local no meio (`sudo pg_ctlcluster 16 main stop/start`).
   - `API_EXTERNA=http://<ip-da-máquina>:5080` imita o proxy do Render (endereço que não é localhost).

Cada linha sai como OK ou FALHA, com números (quantos marcaram, tempo de resposta).

## Rodada grande (15 salões, 500 clientes cada, um mês de agenda cheia)
`node tools/carga/teste3.mjs preparar` cria os salões e enche o banco local; `DEGRAUS=10,20,50 ROTULO=... node tools/carga/teste3.mjs carga`
aumenta o número de pessoas usando juntas e mostra pedidos por segundo, tempo de resposta e erros em cada degrau.
Para imitar o Render, limite a CPU do processo da API (0,1 CPU = grátis, 0,5 CPU = plano de US$ 7), por exemplo com cgroups.
