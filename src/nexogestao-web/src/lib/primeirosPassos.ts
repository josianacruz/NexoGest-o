// "Comece por aqui" do Início: com a loja zerada, mostra 3 passos simples, do jeito do ramo.
// Cada passo some (vira ✓) quando já foi feito; quando os três estão feitos, o cartão não aparece mais.
// Sem import de outros arquivos: os testes rodam este arquivo direto no Node.

export type Feito = "servico" | "cliente" | "produto" | "agendamento" | "venda";

export interface PassoInicial {
  id: Feito;
  texto: string;
  botao: string;
  href: string | null; // null = abre o agendamento rápido ali mesmo
  tutorial: string | null; // tela que tem o "Me mostra como" (tutorial na tela)
}

interface Loja {
  modulos: readonly string[];
  comandasHabilitadas?: boolean;
  tipoNegocio?: string | null;
}

// Salão fala "a cliente"; os outros ramos, "o cliente".
export const umaCliente = (tipoNegocio?: string | null) => (tipoNegocio === "Beleza" || tipoNegocio === "Saude" ? "uma cliente" : "um cliente");

export function passosIniciais(loja: Loja): PassoInicial[] {
  const tem = (m: string) => loja.modulos.includes(m);
  const uma = umaCliente(loja.tipoNegocio);
  if (tem("Agenda") && tem("Servicos")) {
    return [
      { id: "servico", texto: "Cadastre um serviço (nome, preço e quanto tempo leva)", botao: "Cadastrar serviço", href: "/servicos", tutorial: "/servicos" },
      ...(tem("Clientes") ? [{ id: "cliente" as const, texto: `Cadastre ${uma} (nome e celular)`, botao: "Cadastrar cliente", href: "/clientes", tutorial: "/clientes" }] : []),
      { id: "agendamento", texto: "Faça o primeiro agendamento", botao: "Agendar agora", href: null, tutorial: "/agenda" },
    ];
  }
  if (tem("Produtos") && (tem("Vendas") || tem("Comandas"))) {
    const comida = tem("Comandas") && loja.comandasHabilitadas !== false && !tem("Interesses");
    const vender = tem("Vendas")
      ? { id: "venda" as const, texto: comida ? "Faça a primeira venda (ou abra uma comanda)" : "Faça a primeira venda", botao: "Fazer uma venda", href: "/vendas?nova=1", tutorial: "/vendas" }
      : // App Entrega (sem Vendas): o passo é ligar o pedido pelo site e mandar o link.
        { id: "venda" as const, texto: "Ligue o pedido pelo site e mande o link da loja para os clientes", botao: "Pedidos pelo site", href: "/pedidos-online", tutorial: "/pedidos-online" };
    return [
      { id: "produto", texto: comida ? "Cadastre um item do cardápio (nome e preço)" : "Cadastre um produto (nome e preço)", botao: comida ? "Cadastrar item" : "Cadastrar produto", href: "/produtos", tutorial: "/produtos" },
      ...(!comida && tem("Clientes") ? [{ id: "cliente" as const, texto: `Cadastre ${uma} (nome e celular)`, botao: "Cadastrar cliente", href: "/clientes", tutorial: "/clientes" }] : []),
      vender,
    ];
  }
  return [];
}

// O cartão aparece enquanto falta algum passo. Sem passos para o ramo, não aparece.
export function mostrarComecePorAqui(passos: readonly PassoInicial[], feitos: ReadonlySet<Feito>): boolean {
  return passos.length > 0 && passos.some((p) => !feitos.has(p.id));
}

export const chaveDosPassos = (empresaId: number) => `nexo_primeiros_passos_${empresaId}`;
