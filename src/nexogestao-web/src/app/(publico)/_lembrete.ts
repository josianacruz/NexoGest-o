import { API_URL, FalhaDeRede, apiFetch } from "../../lib/api";
import { mensagemDeErro } from "./_dados";

// Chamadas públicas (sem login) do link do lembrete: a cliente confirma, remarca ou cancela o próprio horário.

export interface LembretePublico {
  empresaNome: string;
  empresaWhatsApp: string | null;
  primeiroNome: string;
  servicoNome: string;
  dataHora: string;
  duracaoMinutos: number;
  status: "Agendado" | "Confirmado" | "Concluido" | "Cancelado" | "Faltou";
  resposta: "Confirmou" | "Remarcou" | "Cancelou" | null;
  passou: boolean;
  podeConfirmar: boolean;
  podeMudar: boolean;
  falarComALoja: boolean;
  horasMinimasCancelamento: number;
}

type Resultado<T> = { ok: true; dados: T } | { ok: false; status: number; mensagem: string };

const base = (token: string) => `${API_URL}/api/publico/lembretes/${encodeURIComponent(token)}`;

async function enviar<T>(url: string, corpo: unknown, padrao: string): Promise<Resultado<T>> {
  try {
    const res = await apiFetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo ?? {}) }, { timeoutMs: 60_000 });
    if (!res.ok) return { ok: false, status: res.status, mensagem: await mensagemDeErro(res, padrao) };
    return { ok: true, dados: (await res.json()) as T };
  } catch (e) {
    // Sem rede: nada foi gravado, então a cliente pode tocar de novo.
    return { ok: false, status: 0, mensagem: e instanceof FalhaDeRede ? e.message : padrao };
  }
}

export async function obterLembrete(token: string): Promise<LembretePublico> {
  const res = await apiFetch(base(token), { cache: "no-store" });
  if (!res.ok) throw new Error(await mensagemDeErro(res, "Não foi possível abrir este link."));
  return res.json();
}

export const confirmarHorario = (token: string) => enviar<{ status: string }>(`${base(token)}/confirmar`, {}, "Não foi possível confirmar. Tente de novo.");

export const cancelarHorario = (token: string) => enviar<{ status: string }>(`${base(token)}/cancelar`, {}, "Não foi possível cancelar. Tente de novo.");

export async function horariosParaRemarcar(token: string, data: string): Promise<string[]> {
  const res = await apiFetch(`${base(token)}/horarios?data=${data}`);
  if (!res.ok) throw new Error(await mensagemDeErro(res, "Não foi possível buscar os horários."));
  return res.json();
}

export const remarcarHorario = (token: string, data: string, hora: string) =>
  enviar<{ dataHora: string; status: string }>(`${base(token)}/remarcar`, { data, hora }, "Não foi possível remarcar. Tente de novo.");

// "Tenho uma dúvida": a pergunta vai para o sininho da loja, que responde pelo WhatsApp.
export const enviarDuvida = (token: string, texto: string) =>
  enviar<{ enviada: boolean }>(`${base(token)}/duvida`, { texto }, "Não foi possível enviar a dúvida. Tente de novo.");
