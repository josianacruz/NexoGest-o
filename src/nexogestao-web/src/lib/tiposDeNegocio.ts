// Tipos de negócio que a pessoa escolhe no cadastro, no primeiro acesso e em Configurações. A lista de módulos de cada
// tipo mora no servidor (PerfisDeAcesso): aqui só está o texto para mostrar. O menu lateral exibe o que a empresa tem ligado.
//
// O cartão começa pelo que a pessoa FAZ ("Vendo produtos"), não pelo nome do ramo: quem revende produtos de beleza
// escolhia "Beleza" e caía na agenda de salão. Por isso "Vendo produtos" vem primeiro e os exemplos citam revenda.
export interface TipoDeNegocio {
  perfil: "Salao" | "Loja" | "Deposito" | "Alimentacao" | "ServicosGerais" | "Entrega"; // nome do perfil na API
  tipoNegocio: number; // valor do enum TipoNegocio do servidor (Comercio 0, Alimentacao 1, Beleza 2, Servicos 4)
  nomeServidor: string; // como o servidor devolve o TipoNegocio (ex.: "Comercio")
  acao: string; // a pergunta respondida no cartão: o que a pessoa faz
  nome: string; // nome curto do ramo
  exemplos: string;
  icone: string;
  mostra: string;
}

export const TIPOS_DE_NEGOCIO: TipoDeNegocio[] = [
  { perfil: "Loja", tipoNegocio: 0, nomeServidor: "Comercio", acao: "Vendo produtos", nome: "Loja e revenda", exemplos: "Loja, revenda, roupas, semijoias, cosméticos", icone: "🛍️", mostra: "Vendas, produtos, estoque, caixa, clientes, cobranças, marketing e relatórios" },
  { perfil: "Deposito", tipoNegocio: 0, nomeServidor: "Comercio", acao: "Vendo bebida e entrego", nome: "Depósito e bar", exemplos: "Depósito de bebidas, adega, disk cerveja, bar com entrega", icone: "🍺", mostra: "Vendas bipando no celular, estoque, caixa, comandas e entregas com motoboy, clientes, cobranças e relatórios" },
  { perfil: "Salao", tipoNegocio: 2, nomeServidor: "Beleza", acao: "Atendo com horário marcado", nome: "Salão e beleza", exemplos: "Salão, barbearia, manicure, estética, sobrancelha", icone: "💇", mostra: "Agenda, link para a cliente marcar, serviços, clientes, cobranças, marketing e relatórios" },
  { perfil: "Alimentacao", tipoNegocio: 1, nomeServidor: "Alimentacao", acao: "Vendo comida e bebida", nome: "Lanchonete, bar e restaurante", exemplos: "Lanchonete, bar, restaurante, marmitaria, pizzaria", icone: "🍔", mostra: "Vendas, comandas, produtos e cardápio, caixa, marketing e relatórios" },
  { perfil: "Entrega", tipoNegocio: 0, nomeServidor: "Comercio", acao: "Só quero receber pedidos e entregar", nome: "App Entrega", exemplos: "Depósito, adega, lanchonete ou loja que só quer a parte de entrega", icone: "🛵", mostra: "Cardápio com o link da loja, pedido pronto no WhatsApp, entregas com motoboy no mapa, taxa por bairro e relatório de entregas" },
  { perfil: "ServicosGerais", tipoNegocio: 4, nomeServidor: "Servicos", acao: "Presto serviços", nome: "Serviços gerais", exemplos: "Autônomos, técnicos, consertos, aulas, diaristas", icone: "🛠️", mostra: "Agenda, serviços, vendas, clientes, cobranças, marketing e relatórios" },
];

export function tipoPorPerfil(perfil: string | null | undefined): TipoDeNegocio | undefined {
  return TIPOS_DE_NEGOCIO.find((t) => t.perfil.toLowerCase() === (perfil ?? "").toLowerCase());
}

export function tipoPorNumero(valor: number | null | undefined): TipoDeNegocio | undefined {
  return TIPOS_DE_NEGOCIO.find((t) => t.tipoNegocio === valor);
}

// O servidor manda o TipoNegocio pelo nome ("Comercio") ou pelo número; "Saude" usa as telas do salão.
// Loja e Depósito são os dois "Comercio": o que separa é o módulo Comandas (entregas com motoboy), que só o depósito tem.
export function tipoDaEmpresa(tipo: string | number | null | undefined, modulos: readonly string[] = []): TipoDeNegocio | undefined {
  const achado = tipoPeloServidor(tipo);
  // App Entrega: Comercio com Comandas mas sem Vendas (não tem caixa nem venda no balcão).
  if (achado?.perfil === "Loja" && modulos.includes("Comandas") && modulos.length > 0 && !modulos.includes("Vendas")) return tipoPorPerfil("Entrega");
  if (achado?.perfil === "Loja" && modulos.includes("Comandas")) return tipoPorPerfil("Deposito");
  return achado;
}

function tipoPeloServidor(tipo: string | number | null | undefined): TipoDeNegocio | undefined {
  if (typeof tipo === "number") return tipo === 3 ? tipoPorPerfil("Salao") : tipoPorNumero(tipo);
  if (!tipo) return undefined;
  if (tipo.toLowerCase() === "saude") return tipoPorPerfil("Salao");
  return TIPOS_DE_NEGOCIO.find((t) => t.nomeServidor.toLowerCase() === tipo.toLowerCase());
}
