// Rodada maior: 15 salões, 500 clientes cada, um mês de agenda cheia, carga em degraus. SÓ API local.
import { execSync } from 'node:child_process';
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
const API = 'http://127.0.0.1:5080';
const ETAPA = process.argv[2] ?? 'tudo';           // preparar | carga
const DEGRAUS = (process.env.DEGRAUS ?? '20,50,100,200,400').split(',').map(Number);
const SEG = Number(process.env.SEG ?? 30);
const ROTULO = process.env.ROTULO ?? 'sem limite';
const PSQL = (sql) => execSync(`PGPASSWORD=nexo psql -h 127.0.0.1 -U nexo nexo_carga -Atc "${sql.replace(/"/g, '\\"')}"`).toString().trim();
let ipSeq = 1; const novoIp = () => `100.70.${(ipSeq >> 8) & 255}.${ipSeq++ & 255}`;
let celSeq = Math.floor(Math.random() * 1e6);
const cel = () => `1697${String(1000000 + (celSeq++ % 9000000)).slice(-7)}`;

async function req(m, p, { corpo, token } = {}) {
  const h = { 'Content-Type': 'application/json', 'X-Forwarded-For': novoIp() };
  if (token) h.Authorization = `Bearer ${token}`;
  const t0 = performance.now();
  try {
    const r = await fetch(API + p, { method: m, headers: h, body: corpo === undefined ? undefined : JSON.stringify(corpo), signal: AbortSignal.timeout(20000) });
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, json: j, ms: performance.now() - t0, p: m + ' ' + p.replace(/\d+/g, '#').split('?')[0] };
  } catch (e) { return { status: 0, json: String(e), ms: performance.now() - t0, p: m + ' ' + p.replace(/\d+/g, '#').split('?')[0] }; }
}
const dataStr = (d) => d.toISOString().slice(0, 10);
const diasDoMes = (() => { const r = []; const d = new Date(); d.setUTCHours(0, 0, 0, 0); for (let i = 1; r.length < 26; i++) { const x = new Date(d.getTime() + i * 864e5); if (x.getUTCDay() !== 0) r.push(dataStr(x)); } return r; })();
const sorteio = (a) => a[Math.floor(Math.random() * a.length)];

async function preparar() {
  const servicos = [['Corte', 30, 50], ['Escova', 60, 80], ['Hidratação', 60, 90], ['Manicure', 45, 40], ['Sobrancelha', 30, 35], ['Coloração', 120, 200, true]];
  const saloes = [];
  for (let i = 0; i < 15; i++) {
    const email = `salao${i}.${Date.now()}@teste.local`;
    await req('POST', '/api/auth/registrar', { corpo: { email, senha: 'Teste@12345' } });
    const token = (await req('POST', '/api/auth/login', { corpo: { email, senha: 'Teste@12345' } })).json.token;
    const id = (await req('POST', '/api/empresas', { corpo: { nome: `Salão ${i + 1}`, tipoNegocio: 'Beleza' }, token })).json.id;
    await req('PUT', `/api/empresas/${id}/agenda/configuracao`, { token, corpo: { horasAntesLembrete: 24, horasMinimasCancelamento: 2, cobrarCancelamentoForaPrazo: false, horaInicioAtendimento: '08:00', horaFimAtendimento: '18:00' } });
    const ids = [];
    for (const [nome, dur, preco, aval] of servicos) ids.push((await req('POST', `/api/empresas/${id}/servicos`, { token, corpo: { nome, duracaoMinutos: dur, preco, permiteAutoagendamento: true, exigeAvaliacao: !!aval } })).json.id);
    saloes.push({ id, email, token, servicos: ids });
  }
  const antes = Number(PSQL('select pg_database_size(current_database())'));
  const ids = saloes.map(s => s.id).join(',');
  // 500 clientes por salão
  PSQL(`insert into "Clientes" ("EmpresaId","Nome","Telefone","DataCadastro","AniversarioDia","AniversarioMes")
        select e, 'Cliente '||n||' do salão '||e, '(16) 9'||lpad((e*1000+n)::text,8,'0'), now() - (n||' days')::interval, 1+(n%28), 1+(n%12)
        from unnest(array[${ids}]) e, generate_series(1,500) n`);
  const depoisClientes = Number(PSQL('select pg_database_size(current_database())'));
  // Um mês de agenda cheia: segunda a sábado, 08:00–18:00, um atendimento de 30 min a cada meia hora (20 por dia)
  PSQL(`insert into "Agendamentos" ("EmpresaId","ClienteId","ServicoId","ServicoNome","DataHora","DuracaoMinutos","Valor","Status","DataCriacao","Origem")
        select s."EmpresaId", (select c."Id" from "Clientes" c where c."EmpresaId"=s."EmpresaId" order by c."Id" offset ((d*20+h) % 500) limit 1),
               s."Id", s."Nome", (current_date + d) + time '08:00' + (h*30||' minutes')::interval, 30, s."Preco", 0, now(), 1
        from (select distinct on ("EmpresaId") * from "Servicos" where "EmpresaId" in (${ids}) and "Nome"='Corte') s,
             generate_series(1,31) d, generate_series(0,19) h
        where extract(dow from current_date + d) <> 0`);
  const depois = Number(PSQL('select pg_database_size(current_database())'));
  const nAg = Number(PSQL(`select count(*) from "Agendamentos" where "EmpresaId" in (${ids})`));
  const nCl = Number(PSQL(`select count(*) from "Clientes" where "EmpresaId" in (${ids})`));
  const info = { saloes, nAg, nCl, bytesPorCliente: Math.round((depoisClientes - antes) / nCl), bytesPorAgendamento: Math.round((depois - depoisClientes) / nAg), banco: depois };
  writeFileSync('/home/user/carga/saloes.json', JSON.stringify(info));
  console.log(`preparado: ${saloes.length} salões, ${nCl} clientes, ${nAg} agendamentos; ~${info.bytesPorCliente} bytes/cliente, ~${info.bytesPorAgendamento} bytes/agendamento; banco ${(depois / 1048576).toFixed(1)} MB`);
}

async function carga() {
  const { saloes } = JSON.parse(readFileSync('/home/user/carga/saloes.json'));
  // renova os logins (o token pode ter vencido)
  for (const s of saloes) s.token = (await req('POST', '/api/auth/login', { corpo: { email: s.email, senha: 'Teste@12345' } })).json.token;
  const resumo = [];
  for (const n of DEGRAUS) {
    const fim = Date.now() + SEG * 1000; const rs = [];
    const cliente = async () => {
      while (Date.now() < fim) {
        const s = sorteio(saloes); const dia = sorteio(diasDoMes); const sv = s.servicos[Math.floor(Math.random() * 5)];
        rs.push(await req('GET', `/api/publico/empresas/${s.id}/agenda/pagina`));
        const h = await req('GET', `/api/publico/empresas/${s.id}/agenda/horarios?servicoId=${sv}&data=${dia}`); rs.push(h);
        if (Math.random() < 0.5) {
          const livre = Array.isArray(h.json) && h.json.length ? String(sorteio(h.json)).slice(11, 16) : `${String(8 + Math.floor(Math.random() * 10)).padStart(2, '0')}:00`;
          rs.push(await req('POST', `/api/publico/empresas/${s.id}/agenda/agendamento`, { corpo: { servicoId: sv, data: dia, hora: livre, nomeCliente: 'Cliente nova', celular: Math.random() < 0.3 ? `(16) 9${String(s.id * 1000 + 1 + Math.floor(Math.random() * 500)).padStart(8, '0')}` : cel() } }));
        }
      }
    };
    const dona = async () => {
      while (Date.now() < fim) {
        const s = sorteio(saloes); const t = s.token; const dia = sorteio(diasDoMes);
        const ag = await req('GET', `/api/empresas/${s.id}/agendamentos?inicio=${dia}&fim=${diasDoMes[Math.min(25, diasDoMes.indexOf(dia) + 6)]}`, { token: t }); rs.push(ag);
        rs.push(await req('GET', `/api/empresas/${s.id}/agendamentos/resumo`, { token: t }));
        const r = Math.random();
        if (r < 0.25) rs.push(await req('GET', `/api/empresas/${s.id}/clientes`, { token: t }));
        else if (r < 0.5 && Array.isArray(ag.json) && ag.json.length) {
          const a = sorteio(ag.json);
          rs.push(await req('PUT', `/api/empresas/${s.id}/agendamentos/${a.id}/reagendar`, { token: t, corpo: { data: sorteio(diasDoMes), hora: `${String(8 + Math.floor(Math.random() * 10)).padStart(2, '0')}:30`, forcarComConflito: false } }));
        } else if (r < 0.6 && Array.isArray(ag.json) && ag.json.length) {
          rs.push(await req('PUT', `/api/empresas/${s.id}/agendamentos/${sorteio(ag.json).id}/status`, { token: t, corpo: { status: 'Cancelado' } }));
        } else if (r < 0.65) {
          rs.push(await req('PUT', `/api/empresas/${s.id}/agenda/configuracao`, { token: t, corpo: { horasAntesLembrete: 24, horasMinimasCancelamento: 2, cobrarCancelamentoForaPrazo: false, horaInicioAtendimento: Math.random() < .5 ? '08:00' : '09:00', horaFimAtendimento: '18:00' } }));
        } else rs.push(await req('GET', `/api/empresas/${s.id}/clientes/aniversariantes`, { token: t }));
      }
    };
    const donas = Math.max(1, Math.round(n * 0.2));
    await Promise.all([...Array.from({ length: n - donas }, cliente), ...Array.from({ length: donas }, dona)]);
    const ms = rs.map(r => r.ms).sort((a, b) => a - b); const q = (p) => Math.round(ms[Math.min(ms.length - 1, Math.floor(ms.length * p))]);
    const erros = rs.filter(r => r.status >= 500 || r.status === 0);
    const porRota = {}; for (const r of rs) { (porRota[r.p] ??= []).push(r.ms); }
    const lentas = Object.entries(porRota).map(([p, v]) => [p, Math.round(v.sort((a, b) => a - b)[Math.floor(v.length * .95)]), v.length]).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const tiposErro = {}; for (const e of erros) { const k = `${e.status} ${e.p} ${String(e.json?.mensagem ?? e.json).slice(0, 60)}`; tiposErro[k] = (tiposErro[k] ?? 0) + 1; }
    const linha = { rotulo: ROTULO, pessoas: n, pedidos: rs.length, porSeg: Math.round(rs.length / SEG), p50: q(.5), p95: q(.95), pior: q(1), erros: erros.length, pctErro: +(100 * erros.length / rs.length).toFixed(2), lentas, tiposErro: Object.entries(tiposErro).slice(0, 5) };
    resumo.push(linha);
    console.log(JSON.stringify(linha));
    await new Promise(r => setTimeout(r, 3000));
  }
  const dupl = PSQL(`select count(*) from (select 1 from "Agendamentos" where "Status"<>3 group by "EmpresaId","DataHora" having count(*)>1) x`);
  const sobre = PSQL(`select count(*) from "Agendamentos" a join "Agendamentos" b on a."EmpresaId"=b."EmpresaId" and a."Id"<b."Id" and a."Status"<>3 and b."Status"<>3 and a."DataHora" < b."DataHora" + (b."DuracaoMinutos"||' minutes')::interval and b."DataHora" < a."DataHora" + (a."DuracaoMinutos"||' minutes')::interval`);
  console.log(`horários duplicados: ${dupl}; atendimentos encavalados: ${sobre}`);
  const arq = '/home/user/carga/resumo3.json'; const tudo = existsSync(arq) ? JSON.parse(readFileSync(arq)) : [];
  writeFileSync(arq, JSON.stringify([...tudo, ...resumo, { rotulo: ROTULO, dupl, sobre }]));
}
if (ETAPA === 'preparar' || ETAPA === 'tudo') await preparar();
if (ETAPA === 'carga' || ETAPA === 'tudo') await carga();
