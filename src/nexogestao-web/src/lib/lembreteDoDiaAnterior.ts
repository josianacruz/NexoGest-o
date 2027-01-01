// Texto do lembrete do dia anterior (vai pelo WhatsApp da dona, com o link da cliente) e o que a cliente respondeu.
// Puro (sem tela), para os testes conferirem a mensagem.

// A agenda guarda o horário "de relógio" como UTC: lê do mesmo jeito para não andar 3 horas.
const pad = (n: number) => String(n).padStart(2, "0");

export function diaEHoraDoLembrete(dataHoraIso: string) {
  const d = new Date(dataHoraIso);
  const semana = d.toLocaleDateString("pt-BR", { weekday: "long", timeZone: "UTC" });
  return { semana, data: `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}`, hora: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` };
}

export function mensagemDoLembrete(a: { clienteNome: string; servicoNome: string; dataHora: string }, nomeLoja: string, link: string) {
  const primeiro = a.clienteNome.trim().split(/\s+/)[0] ?? "";
  const { semana, data, hora } = diaEHoraDoLembrete(a.dataHora);
  return (
    `Mensagem automática do ${nomeLoja}.\n\n` +
    `Oi, ${primeiro}! Passando para lembrar do seu horário amanhã, ${semana} (${data}), às ${hora}: ${a.servicoNome} no ${nomeLoja}. 💖\n\n` +
    `Por este link você confirma, remarca ou cancela, é rapidinho:\n${link}`
  );
}

// Dia do horário dito como a cliente fala: "hoje", "amanhã" ou "sexta-feira (02/01)". hojeIso = AAAA-MM-DD na loja.
function quandoDoHorario(dataHoraIso: string, hojeIso: string) {
  const { semana, data } = diaEHoraDoLembrete(dataHoraIso);
  const dia = dataHoraIso.slice(0, 10);
  const amanha = new Date(`${hojeIso}T00:00:00Z`);
  amanha.setUTCDate(amanha.getUTCDate() + 1);
  if (dia === hojeIso) return "hoje";
  if (dia === amanha.toISOString().slice(0, 10)) return `amanhã, ${semana} (${data})`;
  return `${semana} (${data})`;
}

// Botões "Confirmar" da agenda e mensagem de "horário marcado": sempre levam o link da cliente (confirma, remarca
// ou cancela). Sem link (não deveria acontecer), pede para responder na conversa.
export function mensagemParaConfirmar(
  a: { clienteNome: string; servicoNome: string; dataHora: string },
  nomeLoja: string,
  link: string | null | undefined,
  hojeIso: string,
  marcadoAgora = false
) {
  const primeiro = a.clienteNome.trim().split(/\s+/)[0] ?? "";
  const { hora } = diaEHoraDoLembrete(a.dataHora);
  const quando = quandoDoHorario(a.dataHora, hojeIso);
  const abertura = marcadoAgora
    ? `Oi, ${primeiro}! Seu horário está marcado: ${a.servicoNome} no ${nomeLoja}, ${quando}, às ${hora}. 💖`
    : `Oi, ${primeiro}! Passando para confirmar o seu horário ${quando}, às ${hora}: ${a.servicoNome} no ${nomeLoja}. 💖`;
  const fim = link
    ? `Por este link você confirma, remarca ou cancela, é rapidinho:\n${link}`
    : "Pode me responder aqui confirmando?";
  return `Mensagem automática do ${nomeLoja}.\n\n${abertura}\n\n${fim}`;
}

// Endereço do link da cliente (mesmo do lembrete de amanhã).
export const linkDoLembrete = (origem: string, token: string | null | undefined) => (token ? `${origem}/lembrete/${token}` : "");

// Hoje na loja (Brasília), AAAA-MM-DD.
export const hojeNaLojaIso = (agora = Date.now()) => new Date(agora - 3 * 3600000).toISOString().slice(0, 10);

const RESPOSTA: Record<string, string> = {
  Confirmou: "Confirmou pelo link ✓",
  Remarcou: "Remarcou pelo link",
  Cancelou: "Cancelou pelo link",
};

export const respostaDaCliente = (r: string | null | undefined) => (r ? RESPOSTA[r] ?? null : null);

// Resposta da dona para a dúvida que a cliente mandou pelo link (ela completa e envia pelo WhatsApp dela).
export function respostaDaDuvida(a: { clienteNome: string; dataHoraAgendamento: string }, nomeLoja: string) {
  const primeiro = a.clienteNome.trim().split(/\s+/)[0] ?? "";
  const { data, hora } = diaEHoraDoLembrete(a.dataHoraAgendamento);
  return `Oi, ${primeiro}! Aqui é do ${nomeLoja}, sobre a sua dúvida do horário de ${data} às ${hora}: `;
}
