// Textos prontos do bloco "Mandar para a cliente" (Início): a dona copia ou manda pelo WhatsApp com um toque.
export interface ServicoDaTabela {
  nome: string;
  preco: number;
  exigeAvaliacao?: boolean;
}

const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Nome da loja sem a frase (Configurações guarda "Nome | frase").
function nomeCurto(nomeLoja: string) {
  return (nomeLoja.split("|")[0] ?? "").trim();
}

export function textoDoLinkDeAgendamento(nomeLoja: string, link: string): string {
  const nome = nomeCurto(nomeLoja);
  return `Oi! Para marcar seu horário${nome ? ` no ${nome}` : ""}, é só tocar no link e escolher o dia e a hora:\n${link}`;
}

// Tabela em texto, um serviço por linha. Serviço com avaliação por foto sai como "a partir de", igual à página de agendar.
export function textoDaTabela(nomeLoja: string, servicos: ServicoDaTabela[], link: string): string {
  const nome = nomeCurto(nomeLoja);
  const linhas = [...servicos]
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
    .map((s) => `• ${s.nome}: ${s.exigeAvaliacao ? `a partir de ${reais(s.preco)}` : reais(s.preco)}`);
  const temAvaliacao = servicos.some((s) => s.exigeAvaliacao);
  return [
    `Oi! Esta é a tabela de serviços${nome ? ` do ${nome}` : ""}:`,
    "",
    ...linhas,
    ...(temAvaliacao ? ["", "Nos serviços com \"a partir de\", o valor final sai depois que você manda uma foto do cabelo pelo link."] : []),
    ...(link ? ["", `Para agendar: ${link}`] : []),
  ].join("\n");
}

// Abre o WhatsApp com o texto pronto; a dona escolhe para quem mandar.
export function linkDoWhatsApp(texto: string): string {
  return `https://wa.me/?text=${encodeURIComponent(texto)}`;
}
