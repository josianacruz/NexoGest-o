// Promoção: uma tela só. Quem trabalha com serviços (salão) cria pela tela do serviço, que já preenche nome e preço,
// gera a arte e pode publicar no link de agendamento. Quem vende produtos continua na tela de promoção de produto.
export function rotaDaPromocao(modulos: string[]): string {
  return modulos.includes("Servicos") ? "/marketing/story-servico" : "/marketing/promocao";
}

// "79,90" ou "79.90" -> 79.9. Vazio ou inválido -> null.
export function lerPreco(texto: string): number | null {
  const t = texto.trim().replace(/\s/g, "");
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function descontoPct(normal: number, promo: number): number | null {
  if (!(normal > 0) || !(promo >= 0) || promo >= normal) return null;
  return Math.round((1 - promo / normal) * 100);
}

// Sem preço especial não é "promoção": a chamada vira "Agenda aberta" para a arte não prometer desconto.
export function chamadaDaArte(chamada: string, temPrecoEspecial: boolean): string {
  return !temPrecoEspecial && /promo/i.test(chamada) ? "Agenda aberta" : chamada;
}

// "2026-12-27" + "14:00" -> "Sábado, 27/12 às 14h"
export function textoDoHorario(data: string, hora: string): string {
  if (!data) return "Escolha o dia e a hora";
  const [a, m, d] = data.split("-").map(Number);
  const semana = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"][new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
  const [h, min] = (hora || "").split(":");
  const quando = hora ? ` às ${Number(h)}h${min && min !== "00" ? min : ""}` : "";
  return `${semana}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}${quando}`;
}

// Rodapé da arte de divulgar: sem QR Code nem o endereço escrito (no celular ninguém aponta a câmera, e o link vai
// clicável na mensagem). Fica só o Instagram, se a dona pôs.
export function rodapeDaArte(instagram: string): { link: string; instagram?: string } {
  const arroba = instagram.trim();
  return arroba ? { link: "", instagram: arroba } : { link: "" };
}
