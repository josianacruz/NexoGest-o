// Regras do "Ver como a cliente": a administradora máster marca a caixinha para ver a loja exatamente como a dona vê.
// Com a caixinha marcada, somem as coisas só de administradora (seção Plataforma do menu, lista de todas as empresas no
// topo) e aparecem as da dona (aviso do teste grátis). Só a faixa roxa fica, para ela desmarcar ou voltar para a
// Administração.

export interface EstadoDaVisao {
  ehAdmin: boolean;
  verComoCliente: boolean;
}

/** A tela está mostrando as coisas de administradora? (falso para a dona e para a administradora em "ver como a cliente") */
export function mostraCoisasDeAdmin(e: EstadoDaVisao): boolean {
  return e.ehAdmin && !e.verComoCliente;
}

/** Seção "Plataforma" do menu (Administração, Monitor, Novos clientes). */
export function mostraMenuPlataforma(e: EstadoDaVisao): boolean {
  return mostraCoisasDeAdmin(e);
}

/** Seletor de empresa no topo: só quando há mais de uma e a pessoa não está vendo como a cliente. */
export function mostraSeletorDeEmpresa(e: EstadoDaVisao & { quantidadeDeEmpresas: number }): boolean {
  if (e.ehAdmin && e.verComoCliente) return false; // a dona vê só o nome da loja dela
  return e.quantidadeDeEmpresas > 1;
}

/** Aviso e tela do teste grátis: a dona vê; a administradora só vê quando está vendo como a cliente. */
export function mostraCoisasDaDona(e: EstadoDaVisao): boolean {
  return !mostraCoisasDeAdmin(e);
}

// ---------------------------------------------------------------------------------------------------------------------
// Trava também no servidor. "Ver como a cliente" é o PADRÃO: ao entrar numa loja, a administradora vê só o que a dona
// vê. Ver tudo (para testar) é uma escolha: desmarcar a caixinha. Enquanto estiver marcada, toda chamada para a API leva
// o cabeçalho abaixo e o servidor recusa os módulos que a loja não tem, como faz com a dona. Para quem não é
// administradora o servidor ignora o cabeçalho (a dona já passa sempre pela trava).
export const CHAVE_VER_COMO_CLIENTE = "nexo_admin_ver_como_cliente";
export const CABECALHO_VER_COMO_CLIENTE = "X-Ver-Como-Cliente";

/** Só "0" (a administradora desmarcou de propósito) desliga. Sem nada guardado, vale "ver como a cliente". */
export function verComoClienteGuardado(valorGuardado: string | null): boolean {
  return valorGuardado !== "0";
}

/** O pedido vai para a nossa API (e não para outro site)? Só aí o cabeçalho é colocado. */
export function vaiParaApi(url: string, apiUrl: string): boolean {
  return !!apiUrl && (url === apiUrl || url.startsWith(apiUrl.replace(/\/$/, "") + "/"));
}

let instalado = false;

/** Coloca o cabeçalho em toda chamada do painel para a API, inclusive nas telas que usam fetch direto. */
export function instalarCabecalhoVerComoCliente(apiUrl: string): void {
  if (instalado || typeof window === "undefined") return;
  instalado = true;
  const original = window.fetch.bind(window);
  window.fetch = (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    let guardado: string | null = null;
    try {
      guardado = localStorage.getItem(CHAVE_VER_COMO_CLIENTE);
    } catch {
      /* sem armazenamento: fica no padrão (ver como a cliente) */
    }
    if (!vaiParaApi(url, apiUrl) || !verComoClienteGuardado(guardado)) return original(entrada, init);
    const headers = new Headers(init?.headers ?? (entrada instanceof Request ? entrada.headers : undefined));
    headers.set(CABECALHO_VER_COMO_CLIENTE, "1");
    return original(entrada, { ...init, headers });
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Entrar e sair de uma loja como suporte.
//  - Ao entrar numa loja (Administração > Entrar neste ambiente), a caixinha volta a ficar marcada: começa vendo como a cliente.
//  - "Sair da loja" apaga a loja escolhida e a caixinha deste aparelho e volta para a Administração.
//  - Ao logar sem loja escolhida, a administradora cai na Administração (e não na primeira loja da lista).
//  - Nas telas da Administração não há faixa de suporte: ela não está dentro de nenhuma loja.

/** Telas da plataforma (Administração, Monitor, Novos clientes). */
export function naAreaDaPlataforma(caminho: string): boolean {
  return caminho === "/admin" || caminho.startsWith("/admin/");
}

/** Para onde a administradora vai quando abre o Início sem ter entrado em nenhuma loja. */
export function destinoDaAdministradora(e: { ehAdmin: boolean; lojaEscolhida: boolean; caminho: string }): string | null {
  return e.ehAdmin && !e.lojaEscolhida && e.caminho === "/inicio" ? "/admin" : null;
}

/** A faixa "você está dentro da loja" aparece? Em toda tela de loja; nunca na Administração. */
export function mostraFaixaDeSuporte(e: { modoSuporte: boolean; caminho: string }): boolean {
  return e.modoSuporte && !naAreaDaPlataforma(e.caminho);
}
