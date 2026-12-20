// Atualiza uma informação sozinha de tempos em tempos (ex.: pedidos de avaliação e o número no menu),
// sem a pessoa precisar recarregar a página. Só busca com a tela à vista: com o celular bloqueado ou a aba
// escondida, não gasta internet nem acorda o servidor à toa. Quando a tela volta a aparecer, atualiza na hora.
export interface Pagina {
  visibilityState: string;
  addEventListener: (tipo: string, f: () => void) => void;
  removeEventListener: (tipo: string, f: () => void) => void;
}

export const UM_MINUTO = 60_000;

export function iniciarAtualizacao(atualizar: () => void, intervaloMs = UM_MINUTO, pagina: Pagina = document): () => void {
  const aVista = () => pagina.visibilityState === "visible";
  const relogio = setInterval(() => {
    if (aVista()) atualizar();
  }, intervaloMs);
  const aoVoltar = () => {
    if (aVista()) atualizar();
  };
  pagina.addEventListener("visibilitychange", aoVoltar);
  return () => {
    clearInterval(relogio);
    pagina.removeEventListener("visibilitychange", aoVoltar);
  };
}
