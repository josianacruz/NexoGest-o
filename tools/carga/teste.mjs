// Teste de carga e de erros do NexoGestão — roda SÓ contra a API local (banco descartável).
const API = process.env.API ?? 'http://127.0.0.1:5080';
if (!/^http:\/\/(127\.0\.0\.1|localhost|10\.|172\.|192\.168\.)/.test(API)) throw new Error('Só rodo contra API local.');

let ipSeq = 1;
const novoIp = () => `100.64.${(ipSeq >> 8) & 255}.${ipSeq++ & 255}`;
const resultados = [];
const anotar = (nome, ok, detalhe) => { resultados.push({ nome, ok, detalhe }); console.log(`${ok ? 'OK  ' : 'FALHA'} ${nome} :: ${detalhe}`); };

async function req(metodo, caminho, { corpo, token, ip, cru } = {}) {
  const h = { 'Content-Type': 'application/json', 'X-Forwarded-For': ip ?? novoIp() };
  if (token) h.Authorization = `Bearer ${token}`;
  const t0 = performance.now();
  try {
    const r = await fetch(API + caminho, { method: metodo, headers: h, body: cru ?? (corpo === undefined ? undefined : JSON.stringify(corpo)) });
    const texto = await r.text();
    let json; try { json = JSON.parse(texto); } catch { json = texto; }
    return { status: r.status, json, ms: performance.now() - t0 };
  } catch (e) { return { status: 0, json: String(e), ms: performance.now() - t0 }; }
}
const conta = (rs) => rs.reduce((m, r) => (m[r.status] = (m[r.status] ?? 0) + 1, m), {});
const pct = (rs, p) => { const v = rs.map(r => r.ms).sort((a, b) => a - b); return Math.round(v[Math.min(v.length - 1, Math.floor(v.length * p))]); };
const proximoDia = (dow, semanas = 1) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + 7 * semanas + ((dow - d.getUTCDay() + 7) % 7)); return d.toISOString().slice(0, 10); };
const jpg = (kb = 20) => { const b = Buffer.alloc(kb * 1024, 7); b[0] = 0xFF; b[1] = 0xD8; b[2] = 0xFF; b[3] = 0xE0; return b.toString('base64'); };
const cel = (n) => `1699${String(1000000 + n).slice(-7)}`;
let celSeq = 1;

async function criarEmpresa(nome, tipo) {
  const email = `dona.${nome.replace(/\W/g, '').toLowerCase()}.${Date.now()}@teste.local`;
  const ip = novoIp();
  await req('POST', '/api/auth/registrar', { corpo: { email, senha: 'Teste@12345' }, ip });
  const l = await req('POST', '/api/auth/login', { corpo: { email, senha: 'Teste@12345' }, ip });
  const token = l.json.token;
  const e = await req('POST', '/api/empresas', { corpo: { nome, segmento: tipo, tipoNegocio: tipo }, token });
  const id = e.json.id;
  await req('PUT', `/api/empresas/${id}/agenda/configuracao`, { corpo: { horasAntesLembrete: 24, horasMinimasCancelamento: 2, cobrarCancelamentoForaPrazo: false, horaInicioAtendimento: '08:00', horaFimAtendimento: '18:00' }, token });
  const s1 = await req('POST', `/api/empresas/${id}/servicos`, { corpo: { nome: 'Corte', duracaoMinutos: 30, preco: 50, permiteAutoagendamento: true }, token });
  const s2 = await req('POST', `/api/empresas/${id}/servicos`, { corpo: { nome: 'Escova e hidratação', duracaoMinutos: 60, preco: 120, permiteAutoagendamento: true, exigeAvaliacao: true }, token });
  return { id, nome, tipo, token, email, corte: s1.json?.id, escova: s2.json?.id, setup: [l.status, e.status, s1.status, s2.status] };
}

async function main() {
  const h = await req('GET', '/health/db');
  console.log('saúde', h.status, JSON.stringify(h.json));

  // ---------- Preparação: empresas de nichos diferentes ----------
  const empresas = await Promise.all([
    criarEmpresa('Salão A', 'Beleza'), criarEmpresa('Salão B', 'Beleza'), criarEmpresa('Clínica C', 'Saude'),
    criarEmpresa('Lanchonete D', 'Alimentacao'), criarEmpresa('Loja E', 'Comercio'), criarEmpresa('Serviços F', 'Servicos'),
  ]);
  for (const e of empresas) console.log('empresa', e.nome, e.id, 'setup', e.setup.join(','), 'corte', e.corte, 'escova', e.escova);
  const [A, B] = empresas;
  const dia = proximoDia(1); // segunda da semana que vem

  // ---------- 1. Página pública com muita gente ao mesmo tempo ----------
  const leituras = await Promise.all(Array.from({ length: 200 }, (_, i) => {
    const e = empresas[i % 2]; const k = i % 4;
    const p = k === 0 ? `/api/publico/empresas/${e.id}/agenda/pagina` : k === 1 ? `/api/publico/empresas/${e.id}/agenda/servicos`
      : k === 2 ? `/api/publico/empresas/${e.id}/agenda/horarios?servicoId=${e.corte}&data=${dia}` : `/api/publico/empresas/${e.id}/cardapio`;
    return req('GET', p);
  }));
  const erros1 = leituras.filter(r => r.status >= 400 || r.status === 0);
  anotar('200 clientes abrindo página/horários/cardápio juntas', erros1.length === 0, `status ${JSON.stringify(conta(leituras))}; metade em ${pct(leituras, .5)} ms, 95% em ${pct(leituras, .95)} ms`);

  // ---------- 2. 30 clientes diferentes no MESMO horário ----------
  const mesmo = await Promise.all(Array.from({ length: 30 }, () => req('POST', `/api/publico/empresas/${A.id}/agenda/agendamento`,
    { corpo: { servicoId: A.corte, data: dia, hora: '10:00', nomeCliente: 'Cliente', celular: cel(celSeq++) } })));
  const ok2 = mesmo.filter(r => r.status === 200).length;
  anotar('30 clientes no mesmo horário (só 1 pode ganhar)', ok2 === 1, `${ok2} marcaram; status ${JSON.stringify(conta(mesmo))}; 95% em ${pct(mesmo, .95)} ms`);

  // ---------- 3. Mesma cliente clicando 5 vezes ----------
  const telRep = cel(celSeq++);
  const rep = await Promise.all(Array.from({ length: 5 }, () => req('POST', `/api/publico/empresas/${A.id}/agenda/agendamento`,
    { corpo: { servicoId: A.corte, data: dia, hora: '11:00', nomeCliente: 'Repetida', celular: telRep } })));
  const ids3 = new Set(rep.filter(r => r.status === 200).map(r => r.json.id));
  anotar('mesma cliente clicando 5 vezes', ids3.size === 1, `${ids3.size} agendamento(s) diferentes; status ${JSON.stringify(conta(rep))}`);

  // ---------- 4. Horário divulgado + link normal no mesmo horário ----------
  const vaga = await req('POST', `/api/empresas/${A.id}/agenda/vagas`, { corpo: { data: dia, hora: '14:00' }, token: A.token });
  let ganhos4 = 0, tent4 = 0;
  for (let rodada = 0; rodada < 5; rodada++) {
    const hora = `${14 + rodada}:00`;
    const v = rodada === 0 ? vaga : await req('POST', `/api/empresas/${A.id}/agenda/vagas`, { corpo: { data: dia, hora }, token: A.token });
    const [r1, r2] = await Promise.all([
      req('POST', `/api/publico/vagas/${v.json.token}/agendamento`, { corpo: { servicoId: A.corte, nomeCliente: 'Pela vaga', celular: cel(celSeq++) } }),
      req('POST', `/api/publico/empresas/${A.id}/agenda/agendamento`, { corpo: { servicoId: A.corte, data: dia, hora, nomeCliente: 'Pelo link', celular: cel(celSeq++) } }),
    ]);
    tent4++; if (r1.status === 200 && r2.status === 200) ganhos4++;
  }
  anotar('horário divulgado + link normal no mesmo horário', ganhos4 === 0, `${ganhos4} de ${tent4} rodadas marcaram 2 pessoas no mesmo horário (vaga status ${vaga.status})`);

  // ---------- 5. Dona marcando no painel + cliente pelo link, juntas ----------
  const cli = await req('POST', `/api/empresas/${A.id}/clientes`, { corpo: { nome: 'Cliente da dona', telefone: cel(celSeq++) }, token: A.token });
  let duplo5 = 0;
  for (let rodada = 0; rodada < 5; rodada++) {
    const hora = `0${8 + (rodada % 2)}:${rodada < 2 ? '00' : '30'}`.slice(-5);
    const horaU = ['08:00', '08:30', '09:00', '09:30', '12:00'][rodada];
    const [d, c] = await Promise.all([
      req('POST', `/api/empresas/${A.id}/agendamentos`, { token: A.token, corpo: { clienteId: cli.json.id, servicoId: A.corte, servicoNome: 'Corte', data: dia, hora: horaU, duracaoMinutos: 30, valor: 50 } }),
      req('POST', `/api/publico/empresas/${A.id}/agenda/agendamento`, { corpo: { servicoId: A.corte, data: dia, hora: horaU, nomeCliente: 'Link', celular: cel(celSeq++) } }),
    ]);
    if (d.status === 200 && c.status === 200) duplo5++;
    void hora;
  }
  anotar('dona no painel + cliente no link, mesmo horário', duplo5 === 0, `${duplo5} de 5 rodadas ficaram com 2 no mesmo horário`);

  // ---------- 6. Avaliação por foto: 20 clientes mandando foto juntas ----------
  const fotos = await Promise.all(Array.from({ length: 20 }, () => req('POST', `/api/publico/empresas/${A.id}/avaliacoes`,
    { corpo: { servicoId: A.escova, nomeCliente: 'Foto', celular: cel(celSeq++), comentario: 'cabelo longo', fotos: [jpg(300), jpg(300), jpg(300)] } })));
  anotar('20 clientes mandando 3 fotos juntas', fotos.every(r => r.status === 200), `status ${JSON.stringify(conta(fotos))}; metade em ${pct(fotos, .5)} ms, 95% em ${pct(fotos, .95)} ms`);

  // mesma cliente mandando 4 vezes (internet que reenviou)
  const telF = cel(celSeq++);
  const fRep = await Promise.all(Array.from({ length: 4 }, () => req('POST', `/api/publico/empresas/${A.id}/avaliacoes`,
    { corpo: { servicoId: A.escova, nomeCliente: 'Foto repetida', celular: telF, fotos: [jpg(50)] } })));
  const tokens6 = new Set(fRep.filter(r => r.status === 200).map(r => r.json.token));
  const lista = await req('GET', `/api/empresas/${A.id}/avaliacoes`, { token: A.token });
  const doTel = Array.isArray(lista.json) ? lista.json.filter(a => (a.clienteTelefone ?? a.telefone ?? a.celular ?? '').replace(/\D/g, '').endsWith(telF.slice(-8)) || a.clienteNome === 'Foto repetida').length : -1;
  anotar('mesma cliente reenviando a foto 4 vezes', tokens6.size === 1, `${tokens6.size} pedidos diferentes criados (${doTel} na lista da dona)`);
  const clientesA = await req('GET', `/api/empresas/${A.id}/clientes`, { token: A.token });
  const arr = Array.isArray(clientesA.json) ? clientesA.json : (clientesA.json?.itens ?? []);
  const dupl = arr.filter(c => c.nome === 'Foto repetida' || c.nome === 'Repetida').length;
  anotar('cadastro da cliente sem duplicar', dupl <= 2, `${dupl} cadastros para 2 celulares repetidos`);

  // dona responde e 2 clientes com orçamento escolhem o mesmo horário
  const pend = Array.isArray(lista.json) ? lista.json.filter(a => a.status === 'AguardandoAvaliacao').slice(0, 4) : [];
  const resp = await Promise.all(pend.map(a => req('POST', `/api/empresas/${A.id}/avaliacoes/${a.id}/responder`, { token: A.token, corpo: { valor: 150, duracaoMinutos: 60 } })));
  anotar('dona respondendo 4 orçamentos juntos', resp.every(r => r.status === 200), `status ${JSON.stringify(conta(resp))}`);
  const toks = resp.filter(r => r.status === 200).map(r => r.json.token);
  const agTok = await Promise.all([
    ...toks.map(t => req('POST', `/api/publico/avaliacoes/${t}/agendar`, { corpo: { data: dia, hora: '16:00' } })),
    req('POST', `/api/publico/empresas/${A.id}/agenda/agendamento`, { corpo: { servicoId: A.corte, data: dia, hora: '16:00', nomeCliente: 'Link 16h', celular: cel(celSeq++) } }),
  ]);
  const ok6 = agTok.filter(r => r.status === 200).length;
  anotar('4 orçamentos + 1 link marcando 16h juntos', ok6 === 1, `${ok6} marcaram; status ${JSON.stringify(conta(agTok))}`);

  // ---------- 7. Uma empresa tentando ver dados de outra ----------
  const fotoB = await req('POST', `/api/publico/empresas/${B.id}/avaliacoes`, { corpo: { servicoId: B.escova, nomeCliente: 'Cliente B', celular: cel(celSeq++), fotos: [jpg(10)] } });
  const listaB = await req('GET', `/api/empresas/${B.id}/avaliacoes`, { token: B.token });
  const avB = Array.isArray(listaB.json) ? listaB.json[0] : null;
  const cliB = await req('POST', `/api/empresas/${B.id}/clientes`, { corpo: { nome: 'Segredo B', telefone: cel(celSeq++) }, token: B.token });
  const cruzados = [
    ['GET', `/api/empresas/${B.id}/clientes`], ['GET', `/api/empresas/${B.id}/agendamentos`], ['GET', `/api/empresas/${B.id}/avaliacoes`],
    ['GET', `/api/empresas/${B.id}/servicos`], ['GET', `/api/empresas/${B.id}/notificacoes`], ['GET', `/api/empresas/${B.id}/promocoes`],
    ['GET', `/api/empresas/${B.id}/produtos`], ['GET', `/api/empresas/${B.id}/vendas`], ['GET', `/api/empresas/${B.id}/contas-receber`],
    ['GET', `/api/empresas/${B.id}/agenda/configuracao`], ['GET', `/api/empresas/${B.id}/relatorios/resumo`],
    ['POST', `/api/empresas/${B.id}/avaliacoes/${avB?.id}/responder`, { valor: 1, duracaoMinutos: 30 }],
    ['PUT', `/api/empresas/${B.id}/servicos/${B.corte}`, { nome: 'hackeado', duracaoMinutos: 30, preco: 1 }],
    ['PUT', `/api/empresas/${B.id}/modulos`, { modulos: [] }],
    // pelo caminho da própria empresa, mas apontando ids da outra
    ['GET', `/api/empresas/${A.id}/avaliacoes/${avB?.id}/fotos/1`], ['POST', `/api/empresas/${A.id}/avaliacoes/${avB?.id}/responder`, { valor: 1, duracaoMinutos: 30 }],
    ['PUT', `/api/empresas/${A.id}/servicos/${B.corte}`, { nome: 'hackeado', duracaoMinutos: 30, preco: 1 }],
    ['PUT', `/api/empresas/${A.id}/clientes/${cliB.json?.id}`, { nome: 'hackeado' }],
    ['POST', `/api/empresas/${A.id}/agendamentos`, { clienteId: cliB.json?.id, servicoNome: 'x', data: dia, hora: '17:00', duracaoMinutos: 30, valor: 1 }],
  ];
  const rc = await Promise.all(cruzados.map(([m, p, c]) => req(m, p, { token: A.token, corpo: c }).then(r => ({ m, p, ...r }))));
  const vazou = rc.filter(r => r.status >= 200 && r.status < 300);
  anotar('empresa A tentando ver/mexer na empresa B', vazou.length === 0, vazou.length ? 'VAZOU: ' + vazou.map(r => `${r.m} ${r.p} -> ${r.status} ${JSON.stringify(r.json).slice(0, 120)}`).join(' | ') : `todas barradas: ${JSON.stringify(conta(rc))}`);
  // serviço da empresa B pelo link público da empresa A
  const pubX = await req('POST', `/api/publico/empresas/${A.id}/agenda/agendamento`, { corpo: { servicoId: B.corte, data: dia, hora: '17:30', nomeCliente: 'x', celular: cel(celSeq++) } });
  const pubY = await req('POST', `/api/publico/empresas/${A.id}/avaliacoes`, { corpo: { servicoId: B.escova, nomeCliente: 'x', celular: cel(celSeq++), fotos: [jpg(5)] } });
  anotar('serviço de B pelo link de A', pubX.status !== 200 && pubY.status !== 200, `agendar ${pubX.status}, foto ${pubY.status}; foto B criada ${fotoB.status}`);
  const semLogin = await req('GET', `/api/empresas/${A.id}/clientes`);
  anotar('painel sem login', semLogin.status === 401, `status ${semLogin.status}`);

  // ---------- 8. Dados errados ----------
  const P = `/api/publico/empresas/${A.id}/agenda/agendamento`;
  const invalidos = [
    ['celular inválido', 'POST', P, { servicoId: A.corte, data: dia, hora: '09:00', nomeCliente: 'x', celular: '123' }],
    ['hora 25:99', 'POST', P, { servicoId: A.corte, data: dia, hora: '25:99', nomeCliente: 'x', celular: cel(celSeq++) }],
    ['hora "abc"', 'POST', P, { servicoId: A.corte, data: dia, hora: 'abc', nomeCliente: 'x', celular: cel(celSeq++) }],
    ['data passada', 'POST', P, { servicoId: A.corte, data: '2020-01-06', hora: '09:00', nomeCliente: 'x', celular: cel(celSeq++) }],
    ['nome enorme', 'POST', P, { servicoId: A.corte, data: dia, hora: '12:30', nomeCliente: 'x'.repeat(5000), celular: cel(celSeq++) }],
    ['serviço que não existe', 'POST', P, { servicoId: 999999, data: dia, hora: '09:00', nomeCliente: 'x', celular: cel(celSeq++) }],
    ['empresa que não existe', 'POST', `/api/publico/empresas/999999/agenda/agendamento`, { servicoId: 1, data: dia, hora: '09:00', nomeCliente: 'x', celular: cel(celSeq++) }],
    ['corpo vazio', 'POST', P, {}],
    ['foto não é imagem', 'POST', `/api/publico/empresas/${A.id}/avaliacoes`, { servicoId: A.escova, nomeCliente: 'x', celular: cel(celSeq++), fotos: [Buffer.from('oi').toString('base64')] }],
    ['foto base64 quebrada', 'POST', `/api/publico/empresas/${A.id}/avaliacoes`, { servicoId: A.escova, nomeCliente: 'x', celular: cel(celSeq++), fotos: ['%%%'] }],
    ['5 fotos', 'POST', `/api/publico/empresas/${A.id}/avaliacoes`, { servicoId: A.escova, nomeCliente: 'x', celular: cel(celSeq++), fotos: [jpg(5), jpg(5), jpg(5), jpg(5), jpg(5)] }],
    ['foto de 600 KB', 'POST', `/api/publico/empresas/${A.id}/avaliacoes`, { servicoId: A.escova, nomeCliente: 'x', celular: cel(celSeq++), fotos: [jpg(600)] }],
    ['dona: hora "abc"', 'POST', `/api/empresas/${A.id}/agendamentos`, { clienteId: cli.json.id, servicoNome: 'x', data: dia, hora: 'abc', duracaoMinutos: 30, valor: 1 }, A.token],
    ['dona: hora "9"', 'POST', `/api/empresas/${A.id}/agendamentos`, { clienteId: cli.json.id, servicoNome: 'x', data: dia, hora: '9', duracaoMinutos: 30, valor: 1 }, A.token],
    ['dona: valor negativo', 'POST', `/api/empresas/${A.id}/agendamentos`, { clienteId: cli.json.id, servicoNome: 'x', data: dia, hora: '17:00', duracaoMinutos: 30, valor: -50 }, A.token],
    ['dona: serviço preço negativo', 'POST', `/api/empresas/${A.id}/servicos`, { nome: 'x', duracaoMinutos: 30, preco: -10 }, A.token],
    ['dona: serviço 0 minutos', 'POST', `/api/empresas/${A.id}/servicos`, { nome: 'x', duracaoMinutos: 0, preco: 10 }, A.token],
    ['dona: vaga hora "xx"', 'POST', `/api/empresas/${A.id}/agenda/vagas`, { data: dia, hora: 'xx' }, A.token],
    ['dona: horário 25:00', 'PUT', `/api/empresas/${A.id}/agenda/configuracao`, { horasAntesLembrete: 24, horasMinimasCancelamento: 2, cobrarCancelamentoForaPrazo: false, horaInicioAtendimento: '25:00', horaFimAtendimento: '08:00' }, A.token],
    ['dona: promoção preço maior', 'POST', `/api/empresas/${A.id}/promocoes`, { servicoId: A.corte, precoPromocional: 999 }, A.token],
    ['horários sem data', 'GET', `/api/publico/empresas/${A.id}/agenda/horarios?servicoId=${A.corte}`],
    ['horários data "abc"', 'GET', `/api/publico/empresas/${A.id}/agenda/horarios?servicoId=${A.corte}&data=abc`],
    ['token de avaliação inventado', 'GET', `/api/publico/avaliacoes/naoexiste123`],
    ['JSON quebrado', 'POST', P, '{"servicoId": '],
  ];
  const ri = await Promise.all(invalidos.map(([n, m, p, c, t]) => req(m, p, typeof c === 'string' ? { cru: c, token: t } : { corpo: c, token: t }).then(r => ({ n, ...r }))));
  const quebrou = ri.filter(r => r.status >= 500 || r.status === 0);
  const aceitou = ri.filter(r => r.status >= 200 && r.status < 300);
  anotar('dados errados sem derrubar (sem erro 500)', quebrou.length === 0, quebrou.length ? 'ERRO 500 em: ' + quebrou.map(r => r.n).join(', ') : 'nenhum erro 500');
  anotar('dados errados recusados', aceitou.length === 0, aceitou.length ? 'ACEITOU: ' + aceitou.map(r => `${r.n} (${r.status})`).join(', ') : 'todos recusados');
  for (const r of ri) console.log('   ', r.n, r.status, JSON.stringify(r.json).slice(0, 100));

  // ---------- 9. Muitas clientes por 30 s (carga contínua) ----------
  const fim = Date.now() + 30_000; const todos = [];
  const usuaria = async (u) => {
    const e = empresas[u % 3]; let n = 0;
    while (Date.now() < fim) {
      todos.push(await req('GET', `/api/publico/empresas/${e.id}/agenda/pagina`));
      todos.push(await req('GET', `/api/publico/empresas/${e.id}/agenda/horarios?servicoId=${e.corte}&data=${proximoDia(2 + (n % 4), 2)}`));
      if (n++ % 3 === 0) {
        const hh = String(8 + Math.floor(Math.random() * 10)).padStart(2, '0') + (Math.random() < .5 ? ':00' : ':30');
        todos.push(await req('POST', `/api/publico/empresas/${e.id}/agenda/agendamento`, { corpo: { servicoId: e.corte, data: proximoDia(2 + (n % 4), 2 + (u % 6)), hora: hh, nomeCliente: 'Carga', celular: cel(celSeq++) } }));
      }
      if (u % 4 === 0) todos.push(await req('GET', `/api/empresas/${e.id}/agendamentos`, { token: e.token }));
    }
  };
  await Promise.all(Array.from({ length: 100 }, (_, u) => usuaria(u)));
  const e9 = todos.filter(r => r.status >= 500 || r.status === 0);
  anotar('100 clientes usando por 30 s', e9.length === 0, `${todos.length} pedidos (${Math.round(todos.length / 30)}/s); status ${JSON.stringify(conta(todos))}; metade em ${pct(todos, .5)} ms, 95% em ${pct(todos, .95)} ms, pior ${pct(todos, 1)} ms`);

  // checagem final no banco: algum horário com 2 pessoas?
  console.log('RESUMO_JSON ' + JSON.stringify({ empresas: empresas.map(e => ({ id: e.id, nome: e.nome })), dia, resultados }));
}
main().catch(e => { console.error(e); process.exit(1); });
