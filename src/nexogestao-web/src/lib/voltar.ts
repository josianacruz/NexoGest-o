// Setinha de voltar do painel: aparece em todas as telas, menos nas de partida (Início e Administração).
// Volta para a tela anterior de verdade (a mesma em que a pessoa estava, com o que ela tinha aberto); se a pessoa
// entrou direto pelo endereço ou recarregou a página, vai para a tela "de cima" (Caixa > Histórico volta para Caixa).

const TELAS_DE_PARTIDA = new Set(["/", "/inicio", "/admin"]);

export function mostraSetaVoltar(caminho: string): boolean {
  return !TELAS_DE_PARTIDA.has(limpar(caminho));
}

export function telaDeCima(caminho: string): string {
  const c = limpar(caminho);
  const partes = c.split("/").filter(Boolean);
  if (partes.length <= 1) return "/inicio";
  return "/" + partes.slice(0, -1).join("/");
}

function limpar(caminho: string): string {
  const semBusca = (caminho || "/").split(/[?#]/)[0];
  return semBusca.length > 1 ? semBusca.replace(/\/+$/, "") || "/" : semBusca;
}
