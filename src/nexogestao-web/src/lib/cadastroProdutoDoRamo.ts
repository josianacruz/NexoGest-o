// Regras do cadastro de produto por ramo. Sem import de outros arquivos: os testes rodam direto no Node.
// Depósito de bebidas é Comércio com Comandas (usa Comandas só pela entrega). Não dá para deduzir pela ausência de
// Interesses: depósito antigo pode ter esse módulo ligado e mesmo assim não é loja/revenda.
export type NichoDoCadastro = "Alimentos" | "Moda" | "BelezaServicos" | "Outros";

export function ehDepositoDeBebidas(
  tipoNegocio: string | number | null | undefined,
  modulos: readonly string[] = []
): boolean {
  const comercio = tipoNegocio === 0 || (typeof tipoNegocio === "string" && tipoNegocio.toLowerCase() === "comercio");
  return comercio && modulos.includes("Comandas");
}

// No depósito, o cadastro é só nome/código/foto/categoria/preço/custo/estoque (e copão/garrafa quando escolher).
// Ingredientes, tamanhos e adicionais são da lanchonete; mesmo se o nicho gravado for Alimentos, não aparecem.
export function nichoDoCadastroProduto(
  nicho: NichoDoCadastro,
  deposito: boolean,
  mostraDuracao: boolean
): NichoDoCadastro {
  if (deposito) return "Outros";
  return nicho === "BelezaServicos" && !mostraDuracao ? "Outros" : nicho;
}

export interface ProdutoParaCopao {
  nome: string;
  categoria?: string | null;
  conteudoMl?: number | null;
  ehCombo?: boolean | null;
}

export type ChaveDoPreparoCopao = "garrafa" | "energetico" | "gelo" | "copo";

export interface ItemDoPreparoCopao {
  chave: ChaveDoPreparoCopao;
  rotulo: string;
  presente: boolean;
}

const semAcento = (texto: string) =>
  texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Antes do primeiro copão, a pessoa precisa ter os itens para escolher e baixar do estoque. A tela usa esta lista
// para avisar e guiar, em vez de mostrar quatro seletores vazios sem explicação.
export function preparoDoCopao(produtos: readonly ProdutoParaCopao[]): ItemDoPreparoCopao[] {
  const comuns = produtos.filter((p) => !p.ehCombo);
  const texto = (p: ProdutoParaCopao) => semAcento(`${p.nome} ${p.categoria ?? ""}`);
  return [
    {
      chave: "garrafa",
      rotulo: "Garrafa para dose (whisky/vodka/gin com ml)",
      presente: comuns.some((p) => (p.conteudoMl ?? 0) > 0),
    },
    { chave: "energetico", rotulo: "Energético", presente: comuns.some((p) => /energ/.test(texto(p))) },
    { chave: "gelo", rotulo: "Gelo", presente: comuns.some((p) => /\bgelo\b/.test(texto(p))) },
    { chave: "copo", rotulo: "Copo", presente: comuns.some((p) => /\bcopo\b/.test(texto(p))) },
  ];
}

// Categoria sugerida pelo nome no depósito. É só sugestão: a tela deixa trocar e não sobrescreve categoria manual.
export function categoriaSugeridaDoProduto(nome: string): string {
  const n = semAcento(nome);
  if (/\b(detergente|sabao|desinfetante|amaciante|alvejante|agua sanitaria|esponja|vassoura|rodo|saco de lixo)\b/.test(n)) return "Limpeza";
  if (/\b(papel higienico|fralda|absorvente|shampoo|condicionador|sabonete|pasta de dente|escova de dente|desodorante|perfume)\b/.test(n)) return "Higiene";
  if (/\b(copo|canudo|guardanapo|prato descartavel|talher descartavel|marmita de isopor|sacola)\b/.test(n)) return "Descartáveis";
  if (/\b(cigarro|paieiro|tabaco|isqueiro)\b/.test(n)) return "Tabacaria";
  if (/\b(carvao|acendedor|espeto|grelha|sal grosso)\b/.test(n)) return "Churrasco";
  if (/\b(salgadinho|amendoim|pipoca|chocolate|bala|chiclete|bolacha|biscoito|sorvete|picole|acai|lanche|pizza|pastel|coxinha|bolo|torta|doce)\b/.test(n)) return "Comida";
  if (/\b(arroz|feijao|macarrao|farinha|acucar|cafe|leite|ovo|queijo|presunto|manteiga|margarina|oleo|azeite|molho|tempero|vinagre|atum|sardinha|milho|ervilha|pao)\b/.test(n)) return "Mercearia";
  if (/\b(whisky|vodka|gin|cachaca|cerveja|energetico|refrigerante|suco|agua|vinho|espumante|tonica|gelo|copao|dose|licor|tequila|rum|conhaque|champanhe|prosecco|isotonico|cha)\b/.test(n)) return "Bebida";
  return "";
}
