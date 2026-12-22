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
