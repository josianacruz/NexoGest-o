# Roteiro de QA (API local)

Testes de ponta a ponta contra a API rodando no seu computador, com um Postgres vazio (nunca produção).

1. Suba a API apontando para um banco descartável (ConnectionStrings__DefaultConnection) em http://127.0.0.1:5104,
   com Jwt__Key/Issuer/Audience quaisquer e Admin__Emails=admin@qa.dev.
2. Rode cada arquivo: `node tools/qa/loja-e-vendas.mjs`, `node tools/qa/comandas-e-cancelar.mjs`,
   `node tools/qa/salao-e-isolamento.mjs`, `node tools/qa/cadastro-e-login.mjs`.

Cada linha sai OK ou FALHA. O script troca o X-Forwarded-For a cada pedido para não bater no limite de tentativas.
Cobre o que os testes automáticos (banco em memória) não alcançam: duplo clique em Fechar comanda e em Cancelar
venda (trava no Postgres), resto em dinheiro indo para Cobranças, isolamento entre empresas por HTTP.
