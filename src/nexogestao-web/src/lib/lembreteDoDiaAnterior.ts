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
