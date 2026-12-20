// Segunda rodada: casos que a primeira misturou + banco fora + IP atrás do proxy.
import { execSync } from 'node:child_process';
const API = process.env.API ?? 'http://127.0.0.1:5080';
const API_EXTERNA = process.env.API_EXTERNA; // mesmo servidor, por um endereço que não é "localhost" (como o proxy do Render)
let ipSeq = 5000;
const novoIp = () => `100.65.${(ipSeq >> 8) & 255}.${ipSeq++ & 255}`;
let celSeq = 50000;
const cel = () => `1698${String(1000000 + celSeq++).slice(-7)}`;
const out = (n, ok, d) => console.log(`${ok ? 'OK  ' : 'FALHA'} ${n} :: ${d}`);
async function req(m, p, { corpo, token, ip, base } = {}) {
  const h = { 'Content-Type': 'application/json', 'X-Forwarded-For': ip ?? novoIp() };
  if (token) h.Authorization = `Bearer ${token}`;
  const t0 = performance.now();
  try { const r = await fetch((base ?? API) + p, { method: m, headers: h, body: corpo === undefined ? undefined : JSON.stringify(corpo) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, json: j, ms: performance.now() - t0 }; }
  catch (e) { return { status: 0, json: String(e), ms: performance.now() - t0 }; }
}
const conta = (rs) => rs.reduce((m, r) => (m[r.status] = (m[r.status] ?? 0) + 1, m), {});
const jpg = (kb) => { const b = Buffer.alloc(kb * 1024, 7); b[0] = 0xFF; b[1] = 0xD8; b[2] = 0xFF; b[3] = 0xE0; return b.toString('base64'); };
const dia = (semanas, dow = 3) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + 7 * semanas + ((dow - d.getUTCDay() + 7) % 7)); return d.toISOString().slice(0, 10); };

async function empresa(nome) {
  const email = `d.${Date.now()}.${Math.random().toString(36).slice(2)}@teste.local`, ip = novoIp();
  await req('POST', '/api/auth/registrar', { corpo: { email, senha: 'Teste@12345' }, ip });
  const token = (await req('POST', '/api/auth/login', { corpo: { email, senha: 'Teste@12345' }, ip })).json.token;
  const id = (await req('POST', '/api/empresas', { corpo: { nome, tipoNegocio: 'Beleza' }, token })).json.id;
  await req('PUT', `/api/empresas/${id}/agenda/configuracao`, { corpo: { horasAntesLembrete: 24, horasMinimasCancelamento: 2, cobrarCancelamentoForaPrazo: false, horaInicioAtendimento: '08:00', horaFimAtendimento: '18:00' }, token });
  const corte = (await req('POST', `/api/empresas/${id}/servicos`, { corpo: { nome: 'Corte', duracaoMinutos: 30, preco: 50, permiteAutoagendamento: true }, token })).json.id;
  const escova = (await req('POST', `/api/empresas/${id}/servicos`, { corpo: { nome: 'Escova', duracaoMinutos: 60, preco: 120, permiteAutoagendamento: true, exigeAvaliacao: true }, token })).json.id;
  return { id, token, corte, escova };
}

const E = await empresa('Salão Rodada 2');
const D = dia(3);

// 1. Orçamentos aceitos + link marcando o mesmo horário
const toks = [];
for (let i = 0; i < 4; i++) {
  const t = (await req('POST', `/api/publico/empresas/${E.id}/avaliacoes`, { corpo: { servicoId: E.escova, nomeCliente: 'Orç ' + i, celular: cel(), fotos: [jpg(20)] } })).json.token;
  toks.push(t);
}
const lista = (await req('GET', `/api/empresas/${E.id}/avaliacoes`, { token: E.token })).json;
for (const a of lista) await req('POST', `/api/empresas/${E.id}/avaliacoes/${a.id}/responder`, { token: E.token, corpo: { valor: 150, duracaoMinutos: 60 } });
const r1 = await Promise.all([...toks.map(t => req('POST', `/api/publico/avaliacoes/${t}/agendar`, { corpo: { data: D, hora: '10:00' } })),
  req('POST', `/api/publico/empresas/${E.id}/agenda/agendamento`, { corpo: { servicoId: E.corte, data: D, hora: '10:00', nomeCliente: 'Link', celular: cel() } })]);
out('4 orçamentos + 1 link no mesmo horário', r1.filter(r => r.status === 200).length === 1, `${r1.filter(r => r.status === 200).length} marcaram; ${JSON.stringify(conta(r1))} ${JSON.stringify(r1.map(r => r.json?.mensagem ?? '').filter(Boolean)).slice(0, 200)}`);

// 2. Nome enorme sozinho
const r2 = await req('POST', `/api/publico/empresas/${E.id}/agenda/agendamento`, { corpo: { servicoId: E.corte, data: D, hora: '12:30', nomeCliente: 'x'.repeat(5000), celular: cel() } });
out('nome com 5000 letras', r2.status === 400, `status ${r2.status} ${JSON.stringify(r2.json).slice(0, 120)}`);

// 3. Mesma cliente: agenda pelo link e manda foto ao mesmo tempo (cadastro duplicado?)
const tel = cel();
await Promise.all([
  req('POST', `/api/publico/empresas/${E.id}/agenda/agendamento`, { corpo: { servicoId: E.corte, data: D, hora: '15:00', nomeCliente: 'Dupla', celular: tel } }),
  req('POST', `/api/publico/empresas/${E.id}/avaliacoes`, { corpo: { servicoId: E.escova, nomeCliente: 'Dupla', celular: tel, fotos: [jpg(5)] } }),
  req('POST', `/api/publico/empresas/${E.id}/avaliacoes`, { corpo: { servicoId: E.escova, nomeCliente: 'Dupla', celular: tel, fotos: [jpg(5)] } }),
]);
const cl = (await req('GET', `/api/empresas/${E.id}/clientes`, { token: E.token })).json;
const n3 = (Array.isArray(cl) ? cl : cl.itens ?? []).filter(c => c.nome === 'Dupla').length;
out('mesma cliente agendando e mandando foto juntas', n3 === 1, `${n3} cadastros da mesma cliente`);

// 4. Horário de atendimento inválido salvo pela dona -> página da cliente
const r4a = await req('PUT', `/api/empresas/${E.id}/agenda/configuracao`, { token: E.token, corpo: { horasAntesLembrete: 24, horasMinimasCancelamento: 2, cobrarCancelamentoForaPrazo: false, horaInicioAtendimento: '18:00', horaFimAtendimento: '08:00' } });
const r4b = await req('GET', `/api/publico/empresas/${E.id}/agenda/horarios?servicoId=${E.corte}&data=${dia(4)}`);
const r4c = await req('PUT', `/api/empresas/${E.id}/agenda/configuracao`, { token: E.token, corpo: { horasAntesLembrete: 24, horasMinimasCancelamento: 2, cobrarCancelamentoForaPrazo: false, horaInicioAtendimento: 'ab:cd', horaFimAtendimento: '99' } });
const r4d = await req('GET', `/api/publico/empresas/${E.id}/agenda/horarios?servicoId=${E.corte}&data=${dia(4)}`);
const r4e = await req('GET', `/api/publico/empresas/${E.id}/agenda/pagina`);
out('dona salva horário trocado (18h às 8h) / "ab:cd"', r4a.status === 400 && r4c.status === 400, `salvar 18-8: ${r4a.status}, horários: ${r4b.status} ${JSON.stringify(r4b.json).slice(0, 60)}; salvar ab:cd: ${r4c.status}, horários: ${r4d.status} ${JSON.stringify(r4d.json).slice(0, 80)}, página: ${r4e.status}`);
await req('PUT', `/api/empresas/${E.id}/agenda/configuracao`, { token: E.token, corpo: { horasAntesLembrete: 24, horasMinimasCancelamento: 2, cobrarCancelamentoForaPrazo: false, horaInicioAtendimento: '08:00', horaFimAtendimento: '18:00' } });

// 5. Limite de "muitas tentativas" quando todo mundo chega pelo mesmo IP (Wi-Fi do salão)
const mesmoIp = '100.99.1.1';
const r5 = await Promise.all(Array.from({ length: 20 }, (_, i) => req('POST', `/api/publico/empresas/${E.id}/agenda/agendamento`, { ip: mesmoIp, corpo: { servicoId: E.corte, data: dia(5), hora: `${String(8 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`, nomeCliente: 'Wi-Fi', celular: cel() } })));
out('20 clientes no mesmo Wi-Fi marcando no mesmo minuto', true, `status ${JSON.stringify(conta(r5))} (o limite é 15 por minuto por endereço)`);

// 6. Atrás do proxy (como no Render): o servidor enxerga o endereço de cada cliente?
if (API_EXTERNA) {
  const rs = [];
  for (let i = 0; i < 20; i++) rs.push(await req('POST', `/api/publico/empresas/${E.id}/agenda/agendamento`, { base: API_EXTERNA, corpo: { servicoId: E.corte, data: dia(6), hora: `${String(8 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`, nomeCliente: 'Proxy ' + i, celular: cel() } }));
  const barradas = rs.filter(r => r.status === 429).length;
  out('20 clientes DIFERENTES vindo pelo proxy', barradas === 0, `${barradas} de 20 receberam "Muitas tentativas" mesmo sendo pessoas diferentes; ${JSON.stringify(conta(rs))}`);
}

// 7. Banco fora do ar no meio do uso
if (process.env.TESTAR_BANCO_FORA) {
  execSync('sudo pg_ctlcluster 16 main stop -m fast');
  const r7 = await Promise.all([
    req('GET', `/api/publico/empresas/${E.id}/agenda/pagina`),
    req('POST', `/api/publico/empresas/${E.id}/agenda/agendamento`, { corpo: { servicoId: E.corte, data: dia(7), hora: '09:00', nomeCliente: 'Banco fora', celular: cel() } }),
    req('POST', `/api/publico/empresas/${E.id}/avaliacoes`, { corpo: { servicoId: E.escova, nomeCliente: 'Banco fora', celular: cel(), fotos: [jpg(5)] } }),
    req('GET', `/api/empresas/${E.id}/agendamentos`, { token: E.token }),
    req('GET', '/health/db'),
  ]);
  out('banco fora: respostas', r7.every(r => r.status === 503), r7.map(r => `${r.status} ${JSON.stringify(r.json).slice(0, 70)} (${Math.round(r.ms)} ms)`).join(' | '));
  execSync('sudo pg_ctlcluster 16 main start');
  await new Promise(r => setTimeout(r, 1500));
  const r8 = await Promise.all([req('GET', `/api/publico/empresas/${E.id}/agenda/pagina`), req('POST', `/api/publico/empresas/${E.id}/agenda/agendamento`, { corpo: { servicoId: E.corte, data: dia(7), hora: '09:30', nomeCliente: 'Voltou', celular: cel() } })]);
  out('banco voltou: sistema volta sozinho', r8.every(r => r.status === 200), r8.map(r => r.status).join(', '));
}
