// Busca de dúvidas ("Tirar dúvida", ao lado do "?"): procura a resposta no próprio manual do sistema, sem IA.
// Tudo roda no aparelho: a pergunta não vai para o servidor nem para nenhum serviço de fora (LGPD), e não fica guardada.
// As respostas vêm de três lugares, sempre só das telas que a loja tem (os mesmos passos do tour, já filtrados por ramo):
//   1. perguntas frequentes do ramo (abaixo), escritas com as palavras que a dona costuma usar;
//   2. o texto do tour/treinamento de cada tela;
//   3. as dicas do botão "?" de cada tela.
// A busca aceita palavras parecidas (fecho/fechar), sem acento e sinônimos do dia a dia (zap = WhatsApp, fiado = cobrança).
// Começa pelo salão (Beleza e Saúde). Os outros ramos ganham as perguntas deles depois.

// Sem import de valores: quem chama passa as dicas do "?" e o rótulo do menu (assim os testes rodam direto no Node).
import type { DicaDeAjuda } from "./ajuda";
import type { PassoDoTour } from "./tour";

export interface PerguntaFrequente {
  id: string;
  href: string; // tela onde a resposta está
  pergunta: string;
  resposta: string;
  botoes?: string[]; // o que tocar depois de abrir a tela, na ordem
  palavras: string[]; // outras palavras que a pessoa pode usar
}

export interface RespostaDaDuvida {
  id: string;
  pergunta: string;
  resposta: string;
  href: string;
  caminho: string[]; // ex.: ["Menu", "Contas", "Fechar conta"]
}

// O botão só aparece nos ramos que já têm perguntas frequentes.
export function buscaDeDuvidasLigada(tipoNegocio: string | null): boolean {
  return tipoNegocio === "Beleza" || tipoNegocio === "Saude";
}

export const PERGUNTAS_DO_SALAO: PerguntaFrequente[] = [
  { id: "fechar-conta", href: "/contas", pergunta: "Como fecho a conta da cliente?", resposta: "Em Contas, toque em Fechar conta quando a cliente for pagar e escolha como ela pagou. O valor vai para os Relatórios.", botoes: ["Fechar conta"], palavras: ["fechar", "conta", "pagar", "pagamento", "receber", "finalizar", "atendimento", "terminou"] },
  { id: "conta-sem-horario", href: "/contas", pergunta: "Chegou uma cliente sem horário. Como registro?", resposta: "Em Contas, toque em Nova conta. Ela serve para quem chegou sem horário marcado.", botoes: ["Nova conta"], palavras: ["encaixe", "avulso", "chegou", "sem horario", "sem marcar", "nova conta"] },
  { id: "agendar", href: "/agenda", pergunta: "Como marco um horário?", resposta: "Em Agenda, toque em Novo agendamento ou num horário livre. Escolha a cliente, o serviço, o dia e a hora, e salve.", botoes: ["Novo agendamento"], palavras: ["marcar", "agendar", "horario", "agendamento", "reservar", "hora"] },
  { id: "link-agendamento", href: "/agenda", pergunta: "Como a cliente marca horário sozinha?", resposta: "Nas configurações da agenda fica o link de agendamento. Mande esse link para as clientes: elas marcam sozinhas, sem senha, nos serviços liberados para o link.", botoes: ["Configurações da agenda", "Link de agendamento"], palavras: ["link", "sozinha", "online", "site", "endereco", "pagina", "internet"] },
  { id: "lembrete", href: "/agenda", pergunta: "Como funciona o lembrete de confirmação?", resposta: "Nas configurações da agenda, em Horas antes para lembrar confirmação, você escolhe com quantas horas de antecedência vem o lembrete.", botoes: ["Configurações da agenda"], palavras: ["lembrete", "lembrar", "confirmar", "confirmacao", "avisar", "aviso"] },
  { id: "cancelamento", href: "/agenda", pergunta: "Como defino o prazo para cancelar sem cobrança?", resposta: "Nas configurações da agenda, em Horas mínimas para cancelamento sem cobrança, você diz até quantas horas antes a cliente pode cancelar sem pagar.", botoes: ["Configurações da agenda"], palavras: ["cancelar", "cancelamento", "desmarcar", "prazo", "multa", "taxa"] },
  { id: "cadastrar-servico", href: "/servicos", pergunta: "Como cadastro um serviço e o preço?", resposta: "Em Meus serviços e preços, toque em Novo serviço e ponha o nome, o preço e quanto tempo ele leva. A agenda usa esse tempo para achar os horários livres.", botoes: ["Novo serviço"], palavras: ["servico", "preco", "valor", "procedimento", "tempo", "duracao", "cadastrar", "mudar preco"] },
  { id: "servico-no-link", href: "/servicos", pergunta: "Como escolho quais serviços aparecem no link?", resposta: "Em Meus serviços e preços, deixe Agendar pelo link marcado nos serviços que podem ser marcados pelo link. Desmarque nos que só você marca.", botoes: ["Agendar pelo link"], palavras: ["link", "aparecer", "esconder", "tirar", "online", "servico"] },
  { id: "foto-antes", href: "/servicos", pergunta: "Como peço foto do cabelo antes de passar o preço?", resposta: "Em Meus serviços e preços, marque Foto antes no serviço. A cliente manda a foto antes de marcar, e você vê e responde o preço em Avaliações.", botoes: ["Foto antes"], palavras: ["foto", "cabelo", "avaliacao", "imagem", "orcamento", "antes"] },
  { id: "responder-avaliacao", href: "/avaliacoes", pergunta: "Onde vejo as fotos que as clientes mandaram?", resposta: "Em Avaliações. Toque em Responder, veja as fotos e diga o valor. Enviar o valor abre o WhatsApp com a mensagem pronta para a cliente.", botoes: ["Responder", "Enviar o valor"], palavras: ["foto", "fotos", "avaliacao", "responder", "orcamento", "cabelo", "valor"] },
  { id: "tabela-de-precos", href: "/tabela-de-servicos", pergunta: "Como mando a tabela de preços para a cliente?", resposta: "Em Mandar preços no WhatsApp fica a sua tabela de preços pronta para mandar pelo WhatsApp, como imagem, PDF ou link. No Início, em Mandar para a cliente, é só tocar em Copiar.", botoes: ["Enviar pelo WhatsApp"], palavras: ["tabela", "precos", "lista", "cardapio", "mandar", "enviar", "pdf"] },
  { id: "comidas-no-salao", href: "/cardapio", pergunta: "Como ponho café, água e lanchinhos no cardápio?", resposta: "Em Comidas e bebidas você monta as comidas e bebidas que oferece no salão.", palavras: ["cafe", "agua", "bebida", "lanchinho", "comida", "oferecer"] },
  { id: "abrir-caixa", href: "/caixa", pergunta: "Como abro o caixa?", resposta: "Em Caixa, toque em Abrir caixa e diga quanto tem de troco na gaveta.", botoes: ["Abrir caixa"], palavras: ["abrir", "caixa", "troco", "comecar", "dia", "gaveta"] },
  { id: "fechar-caixa", href: "/caixa", pergunta: "Como fecho o caixa no fim do dia?", resposta: "Em Caixa, toque em Fechar caixa e conte o dinheiro da gaveta. O sistema mostra se sobrou ou faltou dinheiro.", botoes: ["Fechar caixa"], palavras: ["fechar", "caixa", "fim", "dia", "contar", "gaveta", "sobrou", "faltou"] },
  { id: "retirada", href: "/caixa", pergunta: "Como tiro dinheiro do caixa?", resposta: "Em Caixa, toque em Tirei dinheiro do caixa. Serve para dinheiro que sai da gaveta, como pagar um fornecedor ou levar ao banco.", botoes: ["Tirei dinheiro do caixa"], palavras: ["tirar", "retirar", "retirada", "sangria", "sair", "fornecedor", "banco", "dinheiro"] },
  { id: "entrada", href: "/caixa", pergunta: "Como ponho mais dinheiro no caixa?", resposta: "Em Caixa, toque em Pus dinheiro no caixa. Serve para dinheiro que entra sem ser atendimento, como mais troco.", botoes: ["Pus dinheiro no caixa"], palavras: ["entrada", "colocar", "por", "troco", "dinheiro", "suprimento"] },
  { id: "caixa-obrigatorio", href: "/caixa", pergunta: "Por que o sistema pede para abrir o caixa?", resposta: "Quando Só vender com o caixa aberto está ligado, as telas onde você recebe pedem para abrir o caixa antes. Dá para desligar isso na tela do Caixa.", botoes: ["Só vender com o caixa aberto"], palavras: ["pede", "obrigatorio", "trancado", "bloqueado", "desligar", "nao deixa"] },
  { id: "historico-caixa", href: "/caixa/historico", pergunta: "Onde vejo os caixas dos outros dias?", resposta: "Na tela do Caixa, toque em Histórico. Cada caixa fechado fica guardado ali, com o que entrou, o que saiu e a conta do dinheiro.", palavras: ["historico", "ontem", "outros dias", "anteriores", "passado"] },
  { id: "registrar-fiado", href: "/cobrancas", pergunta: "A cliente pagou o que devia. Como registro?", resposta: "Em Quem me deve, toque em Registrar pagamento e diga quanto e como foi pago.", botoes: ["Registrar pagamento"], palavras: ["fiado", "deve", "devendo", "pagou", "divida", "receber", "quitar"] },
  { id: "cobrar-whatsapp", href: "/cobrancas", pergunta: "Como cobro uma cliente pelo WhatsApp?", resposta: "Em Quem me deve, toque em Cobrar no WhatsApp. Ele abre o WhatsApp com a mensagem de cobrança pronta. As vencidas ficam em vermelho.", botoes: ["Cobrar no WhatsApp"], palavras: ["cobrar", "cobranca", "devendo", "vencida", "atrasada", "mensagem"] },
  { id: "cadastrar-cliente", href: "/clientes", pergunta: "Como cadastro uma cliente?", resposta: "Em Clientes, toque em Novo cliente. Só o nome é obrigatório. Com o telefone, dá para chamar no WhatsApp com um toque.", botoes: ["Novo cliente"], palavras: ["cadastrar", "cliente", "nova", "adicionar", "telefone"] },
  { id: "achar-cliente", href: "/clientes", pergunta: "Como acho uma cliente na lista?", resposta: "Em Clientes, use o campo Buscar: digite parte do nome, do telefone ou do e-mail.", botoes: ["Buscar"], palavras: ["achar", "procurar", "encontrar", "buscar", "lista", "cliente"] },
  { id: "aniversariantes", href: "/marketing", pergunta: "Como vejo as aniversariantes do mês?", resposta: "Em Divulgação, toque em Aniversariantes. Aparece quem faz aniversário no mês, com a mensagem pronta no WhatsApp.", botoes: ["Aniversariantes"], palavras: ["aniversario", "aniversariante", "parabens", "mes"] },
  { id: "promocao", href: "/marketing", pergunta: "Como faço uma arte de promoção?", resposta: "Em Divulgação, toque em Criar promoção e monte a arte com preço, foto e frase de destaque.", botoes: ["Criar promoção"], palavras: ["promocao", "arte", "divulgar", "post", "instagram", "desconto", "propaganda"] },
  { id: "novidade", href: "/inicio", pergunta: "Como publico uma novidade para as clientes?", resposta: "Na tela Início, toque em Enviar novidade. Ela aparece por 24 horas na sua página de agendamento.", botoes: ["Enviar novidade"], palavras: ["novidade", "publicar", "aviso", "recado", "status"] },
  { id: "quanto-ganhei", href: "/relatorios", pergunta: "Quanto eu ganhei no mês?", resposta: "Em Relatórios, escolha o período e veja quanto vendeu, quanto já recebeu e quanto falta receber.", botoes: ["Período"], palavras: ["ganhei", "faturei", "faturamento", "lucro", "quanto", "mes", "semana", "relatorio", "recebi"] },
  { id: "mudar-pix", href: "/configuracoes", pergunta: "Onde mudo a minha chave Pix?", resposta: "Em Configurações, na parte Pix da loja. Só o Dono da loja pode mudar a chave Pix.", botoes: ["Pix da loja"], palavras: ["pix", "chave", "qr", "qrcode", "receber"] },
  { id: "mudar-whatsapp", href: "/configuracoes", pergunta: "Como mudo o WhatsApp do salão?", resposta: "Em Configurações, em WhatsApp da loja, ponha o número e toque em Salvar WhatsApp. Com ele salvo, o botão para falar com você aparece nas páginas da loja.", botoes: ["WhatsApp da loja"], palavras: ["whatsapp", "numero", "telefone", "contato", "mudar"] },
  { id: "mudar-nome", href: "/configuracoes", pergunta: "Como mudo o nome do salão?", resposta: "Em Configurações, em Nome da loja. É o nome que aparece no sistema e nas páginas das suas clientes. Só o Dono da loja pode mudar.", botoes: ["Nome da loja"], palavras: ["nome", "salao", "loja", "mudar", "trocar"] },
  { id: "modo-escuro", href: "/configuracoes", pergunta: "Como deixo a tela escura?", resposta: "Em Configurações, em Aparência, escolha o modo claro ou o escuro. Vale para este aparelho.", botoes: ["Aparência"], palavras: ["escuro", "claro", "tema", "aparencia", "noturno", "cor"] },
];

// Perguntas que aparecem como sugestão antes de digitar.
export const SUGESTOES_DO_SALAO = ["fechar-conta", "link-agendamento", "foto-antes", "fechar-caixa", "mudar-pix"];

// Dicas do "?" que não são do salão (aparecem em telas que vários ramos usam). Ficam fora da busca do salão.
const FORA_DO_SALAO = /venda|comanda|produto|c[oó]digo de barras|estoque/i;

// ---------- Texto ----------

const PARADAS = new Set(
  "a o as os um uma uns umas de da do das dos e ou em no na nos nas para pra pro pros pras por pelo pela com como que qual quais quando onde eu meu minha meus minhas me mim se sua seu suas seus voce ela ele isso esse essa este esta aqui ali la ja tem ter tenho faco fazer faz posso pode consigo consegue da dar e eh sim nao mas so tipo coisa quero queria preciso sistema nexo nexogestao tela".split(" ")
);

// Palavras que querem dizer a mesma coisa para quem pergunta.
const SINONIMOS: string[][] = [
  ["whatsapp", "zap", "zapzap", "wpp", "whats", "wats", "uats"],
  ["pix", "qrcode", "qr"],
  ["cliente", "clientes", "freguesa", "fregues", "pessoa"],
  ["agendar", "marcar", "agendamento", "horario", "reservar", "encaixar"],
  ["cancelar", "desmarcar", "cancelamento"],
  ["fechar", "encerrar", "finalizar", "terminar", "concluir"],
  ["fiado", "devendo", "divida", "pendura", "pendurado", "deve"],
  ["preco", "valor", "custa", "quanto custa"],
  ["foto", "imagem", "print", "selfie"],
  ["servico", "procedimento", "corte", "escova", "progressiva", "alisamento", "unha", "manicure"],
  ["relatorio", "faturamento", "faturei", "ganhei", "lucro", "rendeu"],
  ["link", "site", "endereco", "pagina"],
  ["lembrete", "lembrar", "confirmacao", "confirmar"],
  ["tabela", "cardapio", "lista de precos"],
  ["promocao", "propaganda", "divulgar", "post", "arte"],
  ["aniversario", "aniversariante", "aniversariantes", "parabens"],
  ["retirada", "sangria", "retirar", "tirar"],
  ["escuro", "noturno", "dark"],
  ["mudar", "trocar", "alterar", "editar"],
  ["cadastrar", "adicionar", "incluir", "criar", "colocar"],
];

export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function palavrasDe(texto: string): string[] {
  return normalizar(texto)
    .split(" ")
    .filter((p) => p.length >= 2 && !PARADAS.has(p));
}

const GRUPO = new Map<string, number>();
SINONIMOS.forEach((grupo, i) => grupo.forEach((p) => normalizar(p).split(" ").forEach((x) => GRUPO.set(x, i))));

// Quanto duas palavras combinam: 1 = igual ou sinônimo, 0,8 = mesma raiz (fecho/fechar), 0 = nada.
function combina(a: string, b: string): number {
  if (a === b) return 1;
  const ga = GRUPO.get(a);
  if (ga !== undefined && ga === GRUPO.get(b)) return 1;
  const menor = Math.min(a.length, b.length);
  if (menor < 4) return 0;
  let i = 0;
  while (i < menor && a[i] === b[i]) i++;
  return i >= 4 && i / menor >= 0.7 ? 0.8 : 0;
}

// ---------- Respostas da loja ----------

// Junta tudo o que a loja pode perguntar: perguntas frequentes, tour e dicas do "?", só das telas que ela tem.
export function respostasDaLoja(
  passos: PassoDoTour[],
  tipoNegocio: string | null,
  ajudaDasTelas: Record<string, DicaDeAjuda[]>,
  rotuloNoMenu: (passo: PassoDoTour) => string | null
): (RespostaDaDuvida & { chaves: string[] })[] {
  if (!buscaDeDuvidasLigada(tipoNegocio)) return [];
  const telas = new Map<string, PassoDoTour>();
  for (const p of passos) if (p.id !== "fim") telas.set(p.href, p);
  const menu = (href: string) => {
    const p = telas.get(href);
    const rotulo = p ? rotuloNoMenu(p) : null;
    return rotulo ? ["Menu", ...rotulo.split(" › ")] : ["Menu"];
  };

  const lista: (RespostaDaDuvida & { chaves: string[] })[] = [];
  for (const f of PERGUNTAS_DO_SALAO) {
    if (!telas.has(f.href)) continue;
    lista.push({ id: f.id, pergunta: f.pergunta, resposta: f.resposta, href: f.href, caminho: [...menu(f.href), ...(f.botoes ?? [])], chaves: [f.pergunta, ...f.palavras] });
  }
  for (const p of telas.values()) {
    lista.push({ id: `tela-${p.id}`, pergunta: `Para que serve a tela ${p.titulo}?`, resposta: [p.texto, p.dica].filter(Boolean).join(" "), href: p.href, caminho: menu(p.href), chaves: [p.titulo] });
    for (const d of ajudaDasTelas[p.href] ?? []) {
      if (FORA_DO_SALAO.test(`${d.titulo} ${d.texto}`)) continue;
      lista.push({ id: `dica-${d.alvo}`, pergunta: d.titulo, resposta: d.texto, href: p.href, caminho: [...menu(p.href), d.titulo], chaves: [d.titulo] });
    }
  }
  return lista;
}

// Procura a pergunta nas respostas da loja e devolve as melhores (até 3). Lista vazia = não achou no manual.
export function buscarDuvida(pergunta: string, respostas: (RespostaDaDuvida & { chaves: string[] })[], maximo = 3): RespostaDaDuvida[] {
  const busca = [...new Set(palavrasDe(pergunta))];
  if (busca.length === 0) return [];

  const notas = respostas.map((r, ordem) => {
    const chaves = [...new Set(r.chaves.flatMap(palavrasDe))];
    const corpo = [...new Set(palavrasDe(r.resposta))];
    let nota = 0;
    let achadas = 0;
    for (const b of busca) {
      const naChave = Math.max(0, ...chaves.map((c) => combina(b, c)));
      const noCorpo = Math.max(0, ...corpo.map((c) => combina(b, c)));
      const n = Math.max(naChave * 2, noCorpo * 0.6);
      if (n > 0) achadas++;
      nota += n;
    }
    // Pergunta frequente vem antes do texto geral da tela quando empatam.
    const extra = r.id.startsWith("tela-") || r.id.startsWith("dica-") ? 0 : 0.3;
    return { r, nota: achadas > 0 ? nota + extra * achadas : 0, cobertura: achadas / busca.length, ordem };
  });

  const boas = notas.filter((n) => n.nota >= 1.6 && n.cobertura >= 0.34).sort((a, b) => b.nota - a.nota || a.ordem - b.ordem);
  const melhor = boas[0]?.nota ?? 0;
  const vistos = new Set<string>(); // a mesma resposta (mesmo caminho) só aparece uma vez
  const saida: RespostaDaDuvida[] = [];
  for (const { r, nota } of boas) {
    if (saida.length >= maximo || nota < melhor * 0.6) break;
    const chave = r.caminho.join(">");
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push({ id: r.id, pergunta: r.pergunta, resposta: r.resposta, href: r.href, caminho: r.caminho });
  }
  return saida;
}
