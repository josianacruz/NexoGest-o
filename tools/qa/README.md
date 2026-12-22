# Roteiro de QA (API local)

Testes de ponta a ponta contra a API rodando no seu computador, com um Postgres vazio (nunca produção).

**Jeito fácil:** `tools/qa/diario.sh [pasta]` cria o banco `nexo_diario`, liga a API, roda tudo, confere os pacotes e
escreve um relatório `AAAA-MM-DD.md` na pasta. Sai com código 1 se algo reprovou.

À mão: suba a API apontando para um banco descartável (ConnectionStrings__DefaultConnection) em http://127.0.0.1:5104,
com Jwt__Key/Issuer/Audience quaisquer e Admin__Emails=admin@qa.dev, e rode cada arquivo com `node tools/qa/<arquivo>.mjs`.

Cada linha sai OK ou FALHA. O script troca o X-Forwarded-For a cada pedido para não bater no limite de tentativas.
Cobre o que os testes automáticos (banco em memória) não alcançam: dois cliques ao mesmo tempo (travas no Postgres),
isolamento entre empresas por HTTP em todas as rotas, trava de login, fluxos completos de loja, lanchonete e salão.
