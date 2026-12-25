// O que aparece na tela inicial de cada ramo. Fonte única: a tela só mostra o que serve para a loja.
//  - Loja/revenda: Interesses, Nova venda, Divulgar um produto e Cobranças. Sem lista de clientes (fica em Clientes,
//    no menu) e nada de agenda.
//  - Lanchonete/bar: Comandas, Nova venda e Cobranças.
//  - Salão e serviços: Agendar agora, Enviar novidade, agenda do dia e a lista de clientes com o botão Agendar.
export interface BlocosDoInicio {
  agendarAgora: boolean;
  enviarNovidade: boolean;
  comandas: boolean;
  entregas: boolean;
  interesses: boolean;
  novaVenda: boolean;
  divulgarProduto: boolean;
  cobrancas: boolean;
  agendaDoDia: boolean;
  listaDeClientes: boolean; // a lista do Início existe para marcar horário rápido; sem agenda, não faz sentido ali
}

export function blocosDoInicio(modulos: readonly string[], opcoes: { podeAdministrar?: boolean; comandasHabilitadas?: boolean; papel?: string; tipoNegocio?: string | null } = {}): BlocosDoInicio {
  const tem = (m: string) => modulos.includes(m);
  const agenda = tem("Agenda");
  const caixa = opcoes.papel === "Caixa"; // caixa: só vender/receber/entregas no Início
  // Depósito de bebidas usa Comandas só pela entrega: atalho é Entregas, sem Comandas/Interesses.
  const deposito = opcoes.tipoNegocio === "Comercio" && tem("Comandas");
  return {
    agendarAgora: agenda,
    enviarNovidade: agenda && !!opcoes.podeAdministrar,
    comandas: tem("Comandas") && opcoes.comandasHabilitadas !== false && !deposito,
    entregas: tem("Comandas") && opcoes.comandasHabilitadas !== false,
    interesses: tem("Interesses") && !caixa && !deposito,
    novaVenda: tem("Vendas"),
    divulgarProduto: tem("Produtos") && tem("Interesses") && !caixa && !deposito,
    cobrancas: tem("Cobrancas"),
    agendaDoDia: agenda,
    listaDeClientes: agenda && tem("Clientes"),
  };
}
