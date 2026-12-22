// Teste grátis de 15 dias (o servidor decide; aqui só o texto e o link para contratar).

// Mesmo número do servidor (TesteGratis.Dias). A página inicial e o cadastro mostram este valor.
export const DIAS_TESTE_GRATIS = 15;

export interface AcessoDaLoja {
  situacao: "Liberada" | "EmTeste" | "TesteAcabou" | "Bloqueada";
  testeAte: string | null;
  diasRestantes: number | null;
  bloqueia: boolean;
  whatsAppSuporte: string;
}

// Linha do aviso no topo enquanto a loja está em teste. Nada quando está liberada (paga ou loja antiga).
export function avisoDoTeste(a: AcessoDaLoja | null | undefined): { texto: string; urgente: boolean } | null {
  if (!a || a.situacao !== "EmTeste" || a.diasRestantes == null) return null;
  const d = a.diasRestantes;
  const texto = d <= 1 ? "Seu teste grátis acaba hoje." : `Faltam ${d} dias do seu teste grátis.`;
  return { texto, urgente: d <= 3 };
}

export function linkParaContratar(whatsApp: string, nomeLoja: string): string {
  const msg = `Oi! Quero contratar o NexoGestão para a ${nomeLoja}.`;
  return `https://wa.me/${whatsApp.replace(/\D/g, "")}?text=${encodeURIComponent(msg)}`;
}

// Texto da tela que aparece quando o teste acaba ou a loja foi pausada.
export function tituloDaTelaParada(a: AcessoDaLoja): string {
  return a.situacao === "Bloqueada" ? "O acesso da sua loja está pausado" : "Seu teste grátis terminou";
}

// Rótulo curto para a administradora em Novos clientes.
export function situacaoParaAdmin(situacao: string | undefined, dias: number | null | undefined): { texto: string; tom: "ok" | "aviso" | "neutro" } {
  switch (situacao) {
    case "EmTeste":
      return { texto: dias != null && dias <= 1 ? "Teste acaba hoje" : `Teste: faltam ${dias} dias`, tom: dias != null && dias <= 3 ? "aviso" : "neutro" };
    case "TesteAcabou":
      return { texto: "Teste acabou", tom: "aviso" };
    case "Bloqueada":
      return { texto: "Bloqueada", tom: "aviso" };
    default:
      return { texto: "Liberada", tom: "ok" };
  }
}
