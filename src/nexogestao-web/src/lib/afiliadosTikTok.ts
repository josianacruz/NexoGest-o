// Aba de afiliada do TikTok Shop: regras pequenas da tela, separadas para dar para testar sem navegador.

export type StatusAfiliado = "Ideia" | "VideoFeito" | "Postado";

export const ROTULO_STATUS: Record<StatusAfiliado, string> = {
  Ideia: "Ideia",
  VideoFeito: "Vídeo feito",
  Postado: "Postado",
};

// "39,90", "39.90", "R$ 1.234,56" e "12%" viram número; vazio vira null; texto sem número vira NaN.
export function numeroDigitado(texto: string): number | null {
  const limpo = texto.replace(/[R$\s%]/g, "");
  if (limpo === "") return null;
  const normal = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  return /^\d+(\.\d+)?$/.test(normal) ? Number(normal) : NaN;
}

// Vendas do TikTok aparecem como "1,2 mil vendidos" ou "15 mil+": vira número (arredonda para baixo).
export function vendasDigitadas(texto: string): number | null {
  const t = texto.toLowerCase().replace(/vendid[oa]s?|vendas?|\+|\s/g, "");
  if (t === "") return null;
  const mil = /mil$|k$/.test(t);
  const mi = /mi(lh(ão|ao|ões|oes))?$|m$/.test(t) && !mil;
  const base = numeroDigitado(t.replace(/mil$|k$|mi(lh(ão|ao|ões|oes))?$|m$/, ""));
  if (base === null || Number.isNaN(base)) return NaN;
  return Math.floor(base * (mil ? 1000 : mi ? 1_000_000 : 1));
}

// Achou um link do TikTok no texto colado? (o app do TikTok copia "Olha isso! https://vt.tiktok.com/...")
export function temLinkDoTikTok(texto: string): boolean {
  const m = texto.match(/https?:\/\/[^\s<>"']+/gi) ?? [];
  return m.some((u) => {
    try {
      const host = new URL(u).hostname.toLowerCase();
      return host === "tiktok.com" || host.endsWith(".tiktok.com");
    } catch {
      return false;
    }
  });
}

export function ganhoPorVenda(preco: number | null, comissao: number | null): number | null {
  if (preco === null || comissao === null) return null;
  return Math.round(preco * comissao) / 100;
}
