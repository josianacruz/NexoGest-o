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
