// Textos que mudam conforme o ramo da loja. Fonte única para frases, exemplos e listas que antes eram fixas e falavam
// de salão, lanchonete e loja ao mesmo tempo (ex.: "página onde seus clientes agendam" numa loja de revenda).
// Regra: cada frase só cita o que a loja TEM ligado. Nada de outro ramo aparece para quem não é desse ramo.
// (Sem importar outros arquivos: os testes rodam este arquivo direto no Node.)
export type Nicho = "Alimentos" | "Moda" | "BelezaServicos" | "Outros";

export type Ramo = "Salao" | "Loja" | "Alimentacao" | "ServicosGerais";

/** Ramo da loja pelo tipo de negócio; sem tipo (empresa antiga), deduz pelos módulos. Saúde usa as telas do salão. */
export function ramoDaLoja(tipoNegocio: string | number | null | undefined, modulos: readonly string[] = []): Ramo {
  // Mesmo mapa de lib/tiposDeNegocio.ts: Comercio 0, Alimentacao 1, Beleza 2, Saude 3 (telas do salão), Servicos 4.
  const porNome: Record<string, Ramo> = { comercio: "Loja", alimentacao: "Alimentacao", beleza: "Salao", saude: "Salao", servicos: "ServicosGerais" };
  const porNumero: Record<number, Ramo> = { 0: "Loja", 1: "Alimentacao", 2: "Salao", 3: "Salao", 4: "ServicosGerais" };
  const t = typeof tipoNegocio === "number" ? porNumero[tipoNegocio] : tipoNegocio ? porNome[tipoNegocio.toLowerCase()] : undefined;
  if (t) return t;
  if (modulos.includes("Comandas")) return "Alimentacao";
  if (modulos.includes("Agenda")) return modulos.includes("Vendas") ? "ServicosGerais" : "Salao";
  return "Loja";
}

export const ehSalao = (tipoNegocio: string | number | null | undefined) => ramoDaLoja(tipoNegocio) === "Salao";

/** Exemplos dos campos "Nome da loja" e "Frase abaixo do nome". */
export function exemplosDoNome(ramo: Ramo): { nome: string; frase: string } {
  switch (ramo) {
    case "Salao":
      return { nome: "Ex.: Studio da Débora", frase: "Ex.: Cabelo e unhas com carinho" };
    case "Alimentacao":
      return { nome: "Ex.: Lanchonete do Zé", frase: "Ex.: O melhor lanche do bairro" };
    case "ServicosGerais":
      return { nome: "Ex.: Reparos do João", frase: "Ex.: Conserto rápido e garantido" };
    default:
      return { nome: "Ex.: Loja da Ana", frase: "Ex.: Presentes e novidades toda semana" };
  }
}

function juntar(itens: string[]): string {
  if (itens.length <= 1) return itens[0] ?? "";
  return `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}

/** Onde o nome da loja aparece (Configurações). */
export function ondeApareceONome(modulos: readonly string[]): string {
  const lugares = ["no menu"];
  if (modulos.includes("Agenda")) lugares.push("na página onde seus clientes agendam");
  if (modulos.includes("Interesses")) lugares.push("nas páginas de interesse dos produtos");
  if (modulos.includes("Comandas")) lugares.push("no cardápio para pedir pelo site");
  lugares.push("nas artes de divulgação que você criar a partir de agora");
  return `Aparece ${juntar(lugares)}. Artes e links que você já baixou ou enviou não mudam.`;
}

/** Para que serve o WhatsApp da loja (Configurações e ajuda). */
export function paraQueServeOWhatsApp(modulos: readonly string[]): string {
  if (modulos.includes("Agenda"))
    return "É o número que recebe a confirmação quando a cliente agenda pela sua página. Se ficar em branco, o botão de WhatsApp não aparece para ela.";
  if (modulos.includes("Comandas"))
    return "É o número que aparece para o cliente falar com você no cardápio e nos pedidos pelo site. Se ficar em branco, o botão de WhatsApp não aparece.";
  return "É o número que aparece para o cliente falar com você nas páginas e links da loja. Se ficar em branco, o botão de WhatsApp não aparece.";
}

export function avisoWhatsAppSalvo(modulos: readonly string[], salvo: boolean): string {
  const onde = modulos.includes("Agenda") ? "na página de agendamento das clientes" : "nas páginas da loja";
  return salvo ? `Salvo. O botão de WhatsApp já aparece ${onde}.` : `WhatsApp removido ${modulos.includes("Agenda") ? "da página de agendamento" : "das páginas da loja"}.`;
}

/** Telas onde a loja recebe no balcão (usado no Pix e no Caixa). */
export function telasDeRecebimento(modulos: readonly string[], comandasHabilitadas = true): string[] {
  const telas: string[] = [];
  if (modulos.includes("Vendas")) telas.push("Vendas");
  if (modulos.includes("Comandas") && comandasHabilitadas) telas.push("Comandas");
  if (modulos.includes("Agenda")) telas.push("Contas");
  return telas;
}

export function regraDoCaixa(modulos: readonly string[], comandasHabilitadas = true): string {
  const telas = telasDeRecebimento(modulos, comandasHabilitadas);
  const quem = telas.length ? juntar(telas) : "As telas de receber";
  return `Ligado: ${quem} ${telas.length === 1 ? "pede" : "pedem"} para abrir o caixa antes de receber.`;
}

/** Onde o Pix da loja aparece. */
export function ondeOPixAparece(modulos: readonly string[], comandasHabilitadas = true): string {
  const telas = telasDeRecebimento(modulos, comandasHabilitadas);
  if (modulos.includes("Vendas")) telas.splice(1, 0, "fiado");
  if (modulos.includes("Cobrancas")) telas.push("Quem me deve");
  const site = modulos.includes("Comandas") && comandasHabilitadas ? " Ele também vai no pedido pelo site." : "";
  return `ao receber em ${juntar(telas.length ? telas : ["Quem me deve"])}.${site}`;
}

/** O que a loja usa no sistema (tela de contratar / teste grátis). */
export function oQueALojaUsa(modulos: readonly string[]): string {
  const itens: string[] = [];
  if (modulos.includes("Clientes")) itens.push("clientes");
  if (modulos.includes("Produtos")) itens.push("produtos");
  if (modulos.includes("Vendas")) itens.push("vendas");
  if (modulos.includes("Comandas")) itens.push("comandas");
  if (modulos.includes("Agenda")) itens.push("agenda");
  if (modulos.includes("Servicos")) itens.push("serviços");
  return juntar(itens.length ? itens : ["clientes"]);
}

/** Aviso ao apagar um cliente. */
export function avisoAoApagarCliente(modulos: readonly string[]): string {
  const hist: string[] = [];
  if (modulos.includes("Vendas") || modulos.includes("Comandas")) hist.push("as compras");
  if (modulos.includes("Agenda")) hist.push("os horários");
  return hist.length ? `Sai da sua lista. ${juntar(hist).replace(/^./, (c) => c.toUpperCase())} continuam no histórico.` : "Sai da sua lista. O histórico continua guardado.";
}

/** Tipos de produto que fazem sentido em cada ramo (Configurações e cadastro de produto). */
export function nichosDoRamo(ramo: Ramo): Nicho[] {
  switch (ramo) {
    case "Alimentacao":
      return ["Alimentos"];
    case "Salao":
    case "ServicosGerais":
      return ["BelezaServicos", "Outros"];
    default:
      return ["Moda", "Outros", "Alimentos"]; // loja: roupas, qualquer produto ou depósito de bebidas/doces
  }
}

/** Duração em minutos é de serviço: só para quem atende com horário. */
export function mostraDuracao(ramo: Ramo): boolean {
  return ramo === "Salao" || ramo === "ServicosGerais";
}

/** Exemplo da frase embaixo do nome do produto. */
export function exemploFraseDoProduto(ramo: Ramo): string {
  if (ramo === "Alimentacao") return "Ex.: Feito na hora, com muito queijo";
  if (ramo === "Salao" || ramo === "ServicosGerais") return "Ex.: Deixa o cabelo macio por semanas";
  return "Ex.: Ótimo para presentear";
}

/** Categorias prontas para tocar no cadastro de produto, do jeito do ramo (a pessoa ainda pode escrever outra). */
export function categoriasProntas(ramo: Ramo, nicho?: Nicho | null): string[] {
  if (ramo === "Alimentacao") return ["Bebidas", "Lanches", "Porções", "Pratos", "Sobremesas"];
  if (nicho === "Moda") return ["Roupas", "Calçados", "Acessórios", "Bolsas"];
  if (ramo === "Salao" || ramo === "ServicosGerais") return ["Cabelo", "Unhas", "Pele", "Revenda"];
  return ["Presentes", "Acessórios", "Casa", "Eletrônicos"];
}

/** Exemplo de nome no cadastro de produto, para a tela não ficar vazia. */
export function exemploNomeDoProduto(ramo: Ramo, nicho?: Nicho | null): string {
  if (ramo === "Alimentacao") return "Ex.: X-Burguer, Coca-Cola lata";
  if (nicho === "Moda") return "Ex.: Vestido floral M";
  if (ramo === "Salao" || ramo === "ServicosGerais") return "Ex.: Shampoo hidratante 300 ml";
  return "Ex.: Caneca personalizada";
}
