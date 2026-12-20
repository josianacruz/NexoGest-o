// Contas e textos da tela Monitor (só da administradora máster). Ficam aqui, fora da tela, para terem teste.

export type Nivel = "ok" | "atencao" | "perigo";

// Quanto de um limite já foi usado: até 70% tudo bem, de 70% a 90% atenção, 90% ou mais perigo.
export function nivelDoUso(usado: number, limite: number): { pct: number; nivel: Nivel } {
  const pct = limite > 0 ? Math.min(100, Math.max(0, (usado / limite) * 100)) : 0;
  return { pct, nivel: pct >= 90 ? "perigo" : pct >= 70 ? "atencao" : "ok" };
}

// Tempo de resposta em palavras simples.
export function velocidade(ms: number | null | undefined): { texto: string; nivel: Nivel } {
  if (ms == null) return { texto: "sem medida", nivel: "atencao" };
  if (ms < 800) return { texto: "rápido", nivel: "ok" };
  if (ms < 3000) return { texto: "lento", nivel: "atencao" };
  return { texto: "muito lento", nivel: "perigo" };
}

// "há 5 min", "há 3 h", "há 2 dias", "nunca".
export function haQuantoTempo(iso: string | null | undefined, agora: Date = new Date()): string {
  if (!iso) return "nunca";
  const ms = agora.getTime() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return "nunca";
  const min = Math.max(0, Math.floor(ms / 60_000));
  if (min < 1) return "agora há pouco";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const dias = Math.floor(h / 24);
  return dias === 1 ? "ontem" : `há ${dias} dias`;
}

// Servidor ligado há poucos minutos = acabou de acordar (no Render grátis ele dorme após 15 min sem uso).
export function acabouDeAcordar(ligadoDesde: string | null | undefined, agora: Date = new Date()): boolean {
  if (!ligadoDesde) return false;
  return agora.getTime() - new Date(ligadoDesde).getTime() < 5 * 60_000;
}

export const mb = (bytes: number) => (bytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
export const gb = (bytes: number) => (bytes / 1024 / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
