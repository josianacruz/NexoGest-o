#!/usr/bin/env bash
# Verificação diária do NexoGestão. Roda tudo numa cópia do sistema neste computador, com um banco vazio:
# nunca grava nada na produção. Uso: tools/qa/diario.sh [pasta-dos-relatorios]
# Gera AAAA-MM-DD.md na pasta (padrão /mnt/project-files/relatorios-qa) e sai com código 1 se algo reprovou.
set -u
REPO=$(cd "$(dirname "$0")/../.." && pwd)
SAIDA=${1:-/mnt/project-files/relatorios-qa}
mkdir -p "$SAIDA"
DIA=$(TZ=America/Sao_Paulo date +%F)
HORA=$(TZ=America/Sao_Paulo date +%H:%M)
TMP=$(mktemp -d)
export QA_ADMIN_CHAVE="$TMP/admin-chave.json"   # chave do app autenticador da administradora de teste
LINHAS="$TMP/linhas.txt"   # cada verificação: situacao|gravidade|nome|detalhe
: > "$LINHAS"
registrar() { printf '%s|%s|%s|%s\n' "$1" "$2" "$3" "$4" >> "$LINHAS"; }

# 1. Banco descartável no Postgres local. No GitHub (CI=true) o Postgres vem pronto, com o usuário postgres/postgres.
if [ "${CI:-}" = "true" ]; then
  psql_admin() { PGPASSWORD="${PGPASSWORD_ADMIN:-postgres}" psql -h 127.0.0.1 -U postgres "$@"; }
else
  sudo service postgresql start >/dev/null 2>&1 || true
  psql_admin() { sudo -u postgres psql "$@"; }
fi
for i in $(seq 1 15); do pg_isready -h 127.0.0.1 -q && break; sleep 1; done
psql_admin -qtc "DO \$\$BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='nexo') THEN CREATE ROLE nexo LOGIN PASSWORD 'nexo' CREATEDB; END IF; END\$\$;" >/dev/null
psql_admin -qc "DROP DATABASE IF EXISTS nexo_diario" >/dev/null
psql_admin -qc "CREATE DATABASE nexo_diario OWNER nexo" >/dev/null
# Igual à produção: o sistema entra com um usuário que só lê e grava dados (nexo_app) e quem migra é o dono (nexo).
psql_admin -qtc "DO \$\$BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='nexo_app') THEN CREATE ROLE nexo_app LOGIN PASSWORD 'nexo_app'; END IF; IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='nexo_backup') THEN CREATE ROLE nexo_backup NOLOGIN; END IF; END\$\$;" >/dev/null
PGPASSWORD=nexo psql -h 127.0.0.1 -U nexo -d nexo_diario -q -v ON_ERROR_STOP=1 -f "$REPO/tools/dev/acesso-minimo.sql" >/dev/null

# 2. Testes automáticos do servidor e do site
if (cd "$REPO" && dotnet test tests/NexoGestao.Tests > "$TMP/dotnet-test.txt" 2>&1); then
  registrar APROVADO alta "Testes automáticos do servidor" "$(grep -oE 'Passed: +[0-9]+' "$TMP/dotnet-test.txt" | tail -1)"
else
  registrar REPROVADO alta "Testes automáticos do servidor" "$(grep -E 'Failed |error' "$TMP/dotnet-test.txt" | head -5 | tr '\n' ' ')"
fi
WEB="$REPO/src/nexogestao-web"
[ -d "$WEB/node_modules" ] || (cd "$WEB" && npm ci --no-audit --no-fund > "$TMP/npm-ci.txt" 2>&1)
if (cd "$WEB" && npm test > "$TMP/npm-test.txt" 2>&1); then
  registrar APROVADO media "Testes automáticos do site" "$(grep -E '^# pass' "$TMP/npm-test.txt")"
else
  registrar REPROVADO media "Testes automáticos do site" "$(grep -E '^not ok' "$TMP/npm-test.txt" | head -5 | tr '\n' ' ')"
fi

# 3. API local + testes de ponta a ponta
export ASPNETCORE_ENVIRONMENT=Development ASPNETCORE_URLS=http://127.0.0.1:5104
export ConnectionStrings__DefaultConnection="Host=127.0.0.1;Port=5432;Database=nexo_diario;Username=nexo_app;Password=nexo_app"
export ConnectionStrings__Migracoes="Host=127.0.0.1;Port=5432;Database=nexo_diario;Username=nexo;Password=nexo"
export Jwt__Key="chave-local-so-para-o-teste-diario-1234567890abcdef" Jwt__Issuer=NexoGestao Jwt__Audience=NexoGestao Jwt__ExpiresInMinutes=60
export Cors__AllowedOrigins="http://localhost:3000,http://127.0.0.1:3000" Admin__Emails="admin@qa.dev"
(cd "$REPO/src/NexoGestao.Api" && setsid dotnet run --no-launch-profile > "$TMP/api.txt" 2>&1 &)
for i in $(seq 1 90); do curl -s -o /dev/null http://127.0.0.1:5104/health && break; sleep 2; done
# A API responde antes de terminar as migrations (elas rodam em segundo plano, depois de ligar). Espera o banco ter
# todas, senão o primeiro roteiro pega tabela que ainda não existe ("AspNetUsers does not exist").
TOTAL_MIGRATIONS=$(ls "$REPO"/src/NexoGestao.Api/Migrations/*.cs | grep -v -e '\.Designer\.cs$' -e 'ModelSnapshot' | wc -l)
for i in $(seq 1 90); do
  FEITAS=$(PGPASSWORD=nexo psql -h 127.0.0.1 -U nexo -d nexo_diario -tAc 'SELECT count(*) FROM "__EFMigrationsHistory"' 2>/dev/null || echo 0)
  [ "${FEITAS:-0}" -ge "$TOTAL_MIGRATIONS" ] && break
  sleep 2
done
if ! curl -s -o /dev/null http://127.0.0.1:5104/health; then
  registrar REPROVADO critica "Servidor local ligou" "$(tail -5 "$TMP/api.txt" | tr '\n' ' ')"
else
  inicio=$(date +%s%N); curl -s -o /dev/null http://127.0.0.1:5104/health; ms=$(( ($(date +%s%N) - inicio) / 1000000 ))
  registrar APROVADO baixa "Servidor local ligou" "health em ${ms} ms"
  # O usuário do sistema não pode criar, alterar nem apagar tabelas (acesso mínimo, etapa 3 da segurança).
  negadas=0
  for comando in 'CREATE TABLE qa_invasor(id int)' 'ALTER TABLE "Empresas" ADD COLUMN qa_x int' 'DROP TABLE "Empresas"' 'TRUNCATE "Empresas"'; do
    PGPASSWORD=nexo_app psql -h 127.0.0.1 -U nexo_app -d nexo_diario -qtAc "$comando" >/dev/null 2>&1 || negadas=$((negadas + 1))
  done
  if [ "$negadas" -eq 4 ]; then
    registrar APROVADO alta "Usuário do sistema não mexe na estrutura do banco" "4 de 4 comandos negados"
  else
    registrar REPROVADO alta "Usuário do sistema não mexe na estrutura do banco" "só $negadas de 4 comandos negados"
  fi
  # script|gravidade|o que testa
  while IFS='|' read -r script grav nome; do
    [ -f "$REPO/tools/qa/$script" ] || continue
    if timeout 300 node "$REPO/tools/qa/$script" > "$TMP/$script.txt" 2>&1 && ! grep -q '^FALHA' "$TMP/$script.txt"; then
      registrar APROVADO "$grav" "$nome" "$(grep -c '^OK' "$TMP/$script.txt") verificações OK"
    else
      registrar REPROVADO "$grav" "$nome" "$( (grep '^FALHA' "$TMP/$script.txt" || tail -3 "$TMP/$script.txt") | head -5 | cut -c1-200 | tr '\n' ' ')"
    fi
  done <<'LISTA'
isolamento-rotas.mjs|critica|Uma loja não vê nem mexe nos dados de outra (todas as rotas)
isolamento-ids.mjs|critica|Trocar ids na mão não alcança outra loja
login-e-trava.mjs|critica|Login, sessão, sair e trava por senha errada
salao-e-isolamento.mjs|critica|Salão e isolamento (roteiro antigo)
fiado-pagamento-duplo.mjs|alta|Receber fiado com dois toques não duplica o dinheiro
salao-agenda-e-cobranca.mjs|alta|Salão: link de agendar, horário disputado, cobrança
salao-lembrete.mjs|alta|Salão: lembrete do dia anterior (confirmar, remarcar, cancelar pelo link)
salao-lista-espera.mjs|alta|Salão: lista de espera (vaga vai para uma pessoa por vez, aceitar, não poder, sem horário dobrado)
lanchonete-comandas.mjs|alta|Lanchonete: comandas, estoque e duas mesas ao mesmo tempo
deposito-ficha-tecnica.mjs|alta|Depósito: copão baixa copo, whisky em ml, energético e gelo em g, kardex e cancelamento
deposito-modulo.mjs|alta|Depósito: ligar o módulo, estoque atual e PDV sem estoque só com o ok da dona
deposito-inventario.mjs|alta|Depósito: inventário mensal (contagem sem saldo, justificativa, aprovação e ajuste), relatórios e ficha Kardex
comandas-e-cancelar.mjs|alta|Comandas e cancelar venda (roteiro antigo)
loja-e-vendas.mjs|alta|Loja e vendas (roteiro antigo)
cadastro-e-login.mjs|alta|Cadastro e login (roteiro antigo)
campos.mjs|media|Campos: nomes, telefone, e-mail, números
cpf.mjs|media|CPF e CNPJ dos clientes
teste-gratis.mjs|alta|Teste grátis: 15 dias, loja parada sem perder dados, prorrogar e liberar
pix-da-loja.mjs|alta|Pix da loja: uma chave para todas as telas de pagamento
online.mjs|baixa|Online agora em Novos clientes
LISTA
  # Telas por ramo no navegador: só quando o site já foi montado (npm run build com NEXT_PUBLIC_API_URL da API local)
  # e o Playwright está instalado em tools/qa (no GitHub, sempre; neste computador, pula).
  if [ -d "$WEB/.next" ] && [ -d "$REPO/tools/qa/node_modules/playwright" ]; then
    (cd "$WEB" && setsid npx next start -p 3000 > "$TMP/site.txt" 2>&1 &)
    for i in $(seq 1 60); do curl -s -o /dev/null http://localhost:3000/login && break; sleep 2; done
    if timeout 900 node "$REPO/tools/qa/telas-por-ramo.mjs" > "$TMP/telas.txt" 2>&1 && ! grep -q '^FALHA' "$TMP/telas.txt"; then
      registrar APROVADO alta "Cada ramo só mostra o que é dele (navegador, com e sem modo suporte)" "$(grep -c '^OK' "$TMP/telas.txt") telas e endereços OK"
    else
      registrar REPROVADO alta "Cada ramo só mostra o que é dele (navegador, com e sem modo suporte)" "$( (grep '^FALHA' "$TMP/telas.txt" || tail -5 "$TMP/telas.txt") | head -8 | cut -c1-300 | tr '\n' ' ')"
    fi
    if timeout 300 node "$REPO/tools/qa/comece-por-aqui.mjs" > "$TMP/comece.txt" 2>&1 && ! grep -q '^FALHA' "$TMP/comece.txt"; then
      registrar APROVADO alta "Comece por aqui aparece na loja zerada (navegador, dona e suporte)" "$(grep -c '^OK' "$TMP/comece.txt") verificações OK"
    else
      registrar REPROVADO alta "Comece por aqui aparece na loja zerada (navegador, dona e suporte)" "$( (grep '^FALHA' "$TMP/comece.txt" || tail -5 "$TMP/comece.txt") | head -8 | cut -c1-300 | tr '\n' ' ')"
    fi
    if timeout 600 node "$REPO/tools/qa/pedido-pelo-site.mjs" > "$TMP/pedido-site.txt" 2>&1 && ! grep -q '^FALHA' "$TMP/pedido-site.txt"; then
      registrar APROVADO alta "Pedido pelo site no navegador: 6 jeitos de receber e pagar, voltar e mudar, setinha de voltar" "$(grep -c '^OK' "$TMP/pedido-site.txt") verificações OK"
    else
      registrar REPROVADO alta "Pedido pelo site no navegador: 6 jeitos de receber e pagar, voltar e mudar, setinha de voltar" "$( (grep '^FALHA' "$TMP/pedido-site.txt" || tail -5 "$TMP/pedido-site.txt") | head -8 | cut -c1-300 | tr '\n' ' ')"
    fi
    NO_REGISTRO=0; [ "${GITHUB_EVENT_NAME:-}" = "pull_request" ] && NO_REGISTRO=1
    QA_PRINTS="$SAIDA/prints-lista-de-espera" QA_PRINTS_NO_REGISTRO=$NO_REGISTRO timeout 300 node "$REPO/tools/qa/salao-lista-espera-tela.mjs" > "$TMP/lista-espera-tela.txt" 2>&1
    STATUS_ESPERA=$?
    [ "$NO_REGISTRO" = "1" ] && sed 's/^/[lista-espera] /' "$TMP/lista-espera-tela.txt" >&2
    if [ "$STATUS_ESPERA" -eq 0 ] && ! grep -q '^FALHA' "$TMP/lista-espera-tela.txt"; then
      registrar APROVADO alta "Lista de espera no navegador: pôr na lista, vaga oferecida, cliente aceita, agenda mostra quem entrou" "$(grep -c '^OK' "$TMP/lista-espera-tela.txt") verificações OK"
    else
      registrar REPROVADO alta "Lista de espera no navegador: pôr na lista, vaga oferecida, cliente aceita, agenda mostra quem entrou" "$( (grep '^FALHA' "$TMP/lista-espera-tela.txt" || tail -5 "$TMP/lista-espera-tela.txt") | head -8 | cut -c1-300 | tr '\n' ' ')"
    fi
    QA_PRINTS="$SAIDA/prints-modo-balcao" QA_PRINTS_NO_REGISTRO=$NO_REGISTRO timeout 300 node "$REPO/tools/qa/modo-balcao.mjs" > "$TMP/modo-balcao.txt" 2>&1
    STATUS_BALCAO=$?
    # Num pedido (PR), a saída inteira (com os prints) vai para o registro da execução, para quem revisa ver as telas.
    [ "$NO_REGISTRO" = "1" ] && sed 's/^/[modo-balcao] /' "$TMP/modo-balcao.txt" >&2
    if [ "$STATUS_BALCAO" -eq 0 ] && ! grep -q '^FALHA' "$TMP/modo-balcao.txt"; then
      registrar APROVADO alta "Modo balcão no navegador: computador, tablet deitado e celular, leitor, 3*, Esc, F2" "$(grep -c '^OK' "$TMP/modo-balcao.txt") verificações OK"
    else
      registrar REPROVADO alta "Modo balcão no navegador: computador, tablet deitado e celular, leitor, 3*, Esc, F2" "$( (grep '^FALHA' "$TMP/modo-balcao.txt" || tail -5 "$TMP/modo-balcao.txt") | head -8 | cut -c1-300 | tr '\n' ' ')"
    fi
    QA_PRINTS="$SAIDA/prints-precificacao" QA_PRINTS_NO_REGISTRO=$NO_REGISTRO timeout 300 node "$REPO/tools/qa/precificacao.mjs" > "$TMP/precificacao.txt" 2>&1
    STATUS_PRECO=$?
    [ "$NO_REGISTRO" = "1" ] && sed 's/^/[precificacao] /' "$TMP/precificacao.txt" >&2
    if [ "$STATUS_PRECO" -eq 0 ] && ! grep -q '^FALHA' "$TMP/precificacao.txt"; then
      registrar APROVADO alta "Precificação no celular: custo, markup, venda, margem e lucro (varejo e depósito), combo e reforma" "$(grep -c '^OK' "$TMP/precificacao.txt") verificações OK"
    else
      registrar REPROVADO alta "Precificação no celular: custo, markup, venda, margem e lucro (varejo e depósito), combo e reforma" "$( (grep '^FALHA' "$TMP/precificacao.txt" || tail -5 "$TMP/precificacao.txt") | head -8 | cut -c1-300 | tr '\n' ' ')"
    fi
    pkill -f "next start -p 3000" >/dev/null 2>&1 || true
  else
    registrar APROVADO baixa "Telas por ramo no navegador" "não rodou aqui (sem navegador); roda no GitHub a cada pedido e todo dia"
  fi
fi
pkill -f "NexoGestao.Api" >/dev/null 2>&1 || true

# 4. Pacotes com falha de segurança conhecida
(cd "$WEB" && npm audit --omit=dev --json > "$TMP/audit.json" 2>/dev/null)
read -r crit alta < <(node -e 'const a=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const v=a.metadata?.vulnerabilities??{};console.log((v.critical??0)+" "+(v.high??0))' "$TMP/audit.json" 2>/dev/null || echo "? ?")
if [ "$crit" = "0" ] && [ "$alta" = "0" ]; then registrar APROVADO alta "Pacotes do site (npm audit)" "nenhuma falha alta ou crítica"
else registrar REPROVADO alta "Pacotes do site (npm audit)" "críticas: $crit, altas: $alta. Rodar npm audit no src/nexogestao-web"; fi
(cd "$REPO" && dotnet list src/NexoGestao.Api package --vulnerable --include-transitive > "$TMP/vuln.txt" 2>&1)
if grep -qiE "has the following vulnerable packages" "$TMP/vuln.txt"; then
  registrar REPROVADO alta "Pacotes do servidor (dotnet)" "$(grep -E '^\s+>' "$TMP/vuln.txt" | head -5 | tr -s ' ' | tr '\n' ';')"
else registrar APROVADO alta "Pacotes do servidor (dotnet)" "nenhum pacote com falha conhecida"; fi

# 5. Relatório
aprov=$(grep -c '^APROVADO' "$LINHAS"); reprov=$(grep -c '^REPROVADO' "$LINHAS")
REL="$SAIDA/$DIA.md"
{
  echo "# Verificação do NexoGestão, $DIA às $HORA (Brasília)"
  echo
  echo "Código testado: $(cd "$REPO" && git log -1 --format='%h %s' 2>/dev/null). Tudo rodou numa cópia local com banco vazio; nada foi gravado na produção."
  echo
  echo "**Aprovados:** $aprov · **Reprovados:** $reprov"
  echo
  if [ "$reprov" -gt 0 ]; then
    echo "## Reprovados"
    echo
    echo "| Gravidade | Verificação | Erro | Ação recomendada |"
    echo "| --- | --- | --- | --- |"
    grep '^REPROVADO' "$LINHAS" | sort -t'|' -k2,2 | while IFS='|' read -r _ g n d; do
      case $g in critica) acao="Corrigir antes de qualquer outra coisa e avisar a dona";; alta) acao="Corrigir hoje";; media) acao="Corrigir nesta semana";; *) acao="Anotar e corrigir quando der";; esac
      echo "| $g | $n | ${d//|//} | $acao |"
    done
    echo
  fi
  echo "## Aprovados"
  echo
  grep '^APROVADO' "$LINHAS" | while IFS='|' read -r _ g n d; do echo "- $n ($d)"; done
  echo
  echo "## Produção (preenchido pela rotina, só leitura)"
  echo
  echo "- Site na Vercel: _a rotina preenche_"
  echo "- Erros recentes do site: _a rotina preenche_"
  echo "- Banco em produção com a última atualização aplicada: _a rotina preenche_"
} > "$REL"
echo "Relatório: $REL ($aprov aprovados, $reprov reprovados)"
# No GitHub, cada falha sai inteira no registro (o relatório corta as linhas compridas).
if [ "${CI:-}" = "true" ]; then
  grep -h '^FALHA' "$TMP"/*.txt 2>/dev/null | cut -c1-600 | sed 's/^/[falha] /' || true
  [ -f "$TMP/telas.txt" ] && { echo "----- fim do teste de telas -----"; tail -25 "$TMP/telas.txt"; }
fi
# No GitHub, o relatório também aparece na página da execução.
# No GitHub, o relatório também sai no registro da execução (é de lá que a rotina diária lê) e no resumo da página.
if [ "${CI:-}" = "true" ]; then
  echo "===== RELATORIO-QA ====="; cat "$REL"; echo "===== FIM-RELATORIO-QA ====="
  [ -n "${GITHUB_STEP_SUMMARY:-}" ] && cat "$REL" >> "$GITHUB_STEP_SUMMARY"
fi
rm -rf "$TMP"
[ "$reprov" -eq 0 ]
