// Lista de espera do salão: textos da mensagem que vai pelo WhatsApp da dona (com o link da cliente) e os rótulos
// que a agenda mostra. Puro (sem tela), para os testes conferirem.
//
// A mensagem diz que é automática e leva só o primeiro nome, o dia e a hora (nada de serviço, observação ou saúde).

// A agenda guarda o horário "de relógio" como UTC: lê do mesmo jeito para não andar 3 horas (igual ao lembrete).
const pad = (n: number) => String(n).padStart(2, "0");
function diaEHoraDoLembrete(dataHoraIso: string) {
  const d = new Date(dataHoraIso);
  const semana = d.toLocaleDateString("pt-BR", { weekday: "long", timeZone: "UTC" });
  return { semana, data: `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}`, hora: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` };
}

export const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? "";

export function mensagemDaVaga(a: { clienteNome: string; dataHora: string }, nomeLoja: string, link: string, minutosParaResponder = 60) {
  const { semana, data, hora } = diaEHoraDoLembrete(a.dataHora);
  const prazo = minutosParaResponder >= 60 && minutosParaResponder % 60 === 0
    ? `${minutosParaResponder / 60} ${minutosParaResponder === 60 ? "hora" : "horas"}`
    : `${minutosParaResponder} minutos`;
  return (
    `Mensagem automática do ${nomeLoja}.\n\n` +
    `Oi, ${primeiroNome(a.clienteNome)}! Abriu um horário ${semana} (${data}), às ${hora}, e você está na nossa lista de espera.\n\n` +
    `Quer ficar com ele? Toque no link para aceitar ou dizer que não pode. O horário fica guardado para você por ${prazo}:\n${link}`
  );
}

// Faixa que a cliente aceita, em palavras curtas: "amanhã, 09:00 às 12:00", "qualquer dia".
export function quandoAceita(e: { dia: string | null; horaDe: string | null; horaAte: string | null }, hoje = new Date()) {
  let dia = "qualquer dia";
  if (e.dia) {
    const d = new Date(e.dia);
    const chave = d.toISOString().slice(0, 10);
    const local = (x: Date) => `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
    const amanha = new Date(hoje);
    amanha.setDate(amanha.getDate() + 1);
    if (chave === local(hoje)) dia = "hoje";
    else if (chave === local(amanha)) dia = "amanhã";
    else dia = d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" }).replace(".", "");
  }
  if (e.horaDe && e.horaAte) return `${dia}, ${e.horaDe} às ${e.horaAte}`;
  if (e.horaDe) return `${dia}, a partir das ${e.horaDe}`;
  if (e.horaAte) return `${dia}, até ${e.horaAte}`;
  return dia === "qualquer dia" ? "qualquer dia e horário" : `${dia}, qualquer horário`;
}

const STATUS_OFERTA: Record<string, string> = {
  Aguardando: "Esperando resposta",
  Aceita: "Entrou no lugar ✓",
  Recusada: "Não pode",
  SemResposta: "Não respondeu a tempo",
  Cancelada: "Horário preenchido de outro jeito",
};

export const textoDaOferta = (s: string) => STATUS_OFERTA[s] ?? s;

// Minutos que faltam para a cliente responder (ExpiraEm vem no relógio de Brasília, como a agenda).
export function minutosRestantes(expiraEm: string | null, agora = new Date()) {
  if (!expiraEm) return null;
  const brasilia = agora.getTime() - 3 * 3600_000;
  return Math.max(0, Math.round((new Date(expiraEm).getTime() - brasilia) / 60_000));
}

// ---- escolhas do "Pôr na lista" (pastilhas em vez do seletor de data e hora do celular, que no iPhone não deixa ficar vazio) ----

// Hoje e os próximos dias, no calendário do celular: chave "AAAA-MM-DD" e um rótulo curto ("Hoje", "Amanhã", "sex 1/1").
export function diasParaEscolher(n = 14, hoje = new Date()) {
  const pad2 = (x: number) => String(x).padStart(2, "0");
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + i);
    const chave = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    const semana = d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");
    const rotulo = i === 0 ? "Hoje" : i === 1 ? "Amanhã" : `${semana} ${d.getDate()}/${d.getMonth() + 1}`;
    return { chave, rotulo };
  });
}

// Faixas prontas de horário (as mesmas do link de agendar).
export const PERIODOS_DA_ESPERA = [
  { id: "qualquer", rotulo: "Qualquer horário", de: "", ate: "" },
  { id: "manha", rotulo: "Manhã", de: "08:00", ate: "12:00" },
  { id: "tarde", rotulo: "Tarde", de: "12:00", ate: "18:00" },
  { id: "noite", rotulo: "Noite", de: "18:00", ate: "23:00" },
] as const;

// Horários de meia em meia hora para escolher a faixa na mão ("06:00" a "23:00").
export function horariosDeMeiaEmMeiaHora(de = 6, ate = 23) {
  const lista: string[] = [];
  for (let h = de; h <= ate; h++) {
    lista.push(`${String(h).padStart(2, "0")}:00`);
    if (h < ate) lista.push(`${String(h).padStart(2, "0")}:30`);
  }
  return lista;
}
