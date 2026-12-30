// Busca de dúvidas ("Tirar dúvida", ao lado do "?"): procura a resposta no próprio manual do sistema, sem IA.
// A busca roda no aparelho: a pergunta não vai para o servidor nem para nenhum serviço de fora (LGPD), e não fica guardada.
// As respostas vêm de três lugares, sempre só das telas que esta loja enxerga no menu (trava por ramo e por função):
//   1. perguntas frequentes (abaixo), escritas com as palavras que a dona costuma usar, cada uma marcada com os ramos;
//   2. o texto do tour/treinamento de cada tela;
//   3. as dicas do botão "?" de cada tela.
// A busca aceita palavras parecidas (fecho/fechar), sem acento e sinônimos do dia a dia (zap = WhatsApp, fiado = cobrança).
// Consultas da loja (quanto vendi hoje, quem me deve...) ficam em CONSULTAS: a resposta vem da API da própria loja,
// com o login dela, só quando ela toca em Consultar. Nada vai para IA nenhuma.

// Sem import de valores: quem chama passa o menu, o tour e as dicas do "?" (assim os testes rodam direto no Node).
import type { DicaDeAjuda } from "./ajuda";
import type { PassoDoTour } from "./tour";

export type Ramo = "salao" | "loja" | "deposito" | "comida" | "servicos" | "outro";

// Mesmas regras do menu (menuDoSistema): depósito é Comércio com o módulo Comandas (usado pela entrega).
export function ramoDaLoja(tipoNegocio: string | null, modulos: readonly string[]): Ramo {
  if (tipoNegocio === "Beleza" || tipoNegocio === "Saude") return "salao";
  if (tipoNegocio === "Alimentacao") return "comida";
  if (tipoNegocio === "Servicos") return "servicos";
  if (tipoNegocio === "Comercio") return modulos.includes("Comandas") ? "deposito" : "loja";
  return "outro";
}

// Uma tela do menu que esta loja enxerga (vem de gruposVisiveis).
export interface TelaDoMenu {
  href: string;
  rotulo: string;
}

export interface PerguntaFrequente {
  id: string;
  href: string; // tela onde a resposta está
  via?: string; // tela do menu por onde se chega, quando a da resposta não está no menu (ex.: Histórico do Caixa)
  pergunta: string;
  resposta: string;
  botoes?: string[]; // o que tocar depois de abrir a tela, na ordem
  palavras: string[]; // outras palavras que a pessoa pode usar
  ramos?: Ramo[]; // só estes ramos (sem = todos que têm a tela)
  precisa?: string[]; // outras telas que a loja precisa ter no menu
  guia?: PassoGuiado[]; // passo a passo na tela, quando é mais que tocar nos botões (ex.: campos para preencher)
}

// Um passo do "Me mostra na tela": o balão aponta o botão ou campo de verdade e espera a pessoa fazer.
export interface PassoGuiado {
  rotulo: string; // texto do botão ou do rótulo do campo na tela ("A|B" = A, ou B se não achar A)
  texto: string; // o que o balão diz
  alvo?: string; // data-ajuda do elemento, quando a tela marca ele
  campo?: boolean; // campo para preencher (passa quando a pessoa digita e sai do campo, ou toca em Pronto)
}

// Sem guia escrito à mão, o passo a passo é tocar nos botões da resposta, na ordem.
export function passosDosBotoes(botoes: string[]): PassoGuiado[] {
  return botoes.map((b, i) => ({ rotulo: b, texto: i === 0 ? `Toque em ${b}.` : `Agora toque em ${b}.` }));
}

export interface RespostaDaDuvida {
  id: string;
  pergunta: string;
  resposta: string;
  href: string;
  caminho: string[]; // ex.: ["Menu", "Contas", "Fechar conta"]
  passos?: PassoGuiado[]; // para o "Me mostra na tela"
}

const SALAO: Ramo[] = ["salao"];
const COM_PRODUTOS: Ramo[] = ["loja", "deposito", "comida", "outro"];
const FORA_DO_SALAO: Ramo[] = ["loja", "deposito", "comida", "servicos", "outro"];

// Passo a passo com os campos, nos cadastros mais pedidos. Os nomes são os da tela de hoje.
const GUIA_CLIENTE: PassoGuiado[] = [
  { rotulo: "Novo cliente", texto: "Toque em + Novo cliente." },
  { rotulo: "Nome", campo: true, texto: "Digite o nome. É o único campo obrigatório." },
  { rotulo: "Celular (opcional)|Celular|Telefone", campo: true, texto: "Se quiser, ponha o celular: depois dá para chamar no WhatsApp com um toque." },
  { rotulo: "Salvar cliente|Salvar e agendar|Salvar", texto: "Agora toque em Salvar. Pronto!" },
];
const GUIA_PRODUTO: PassoGuiado[] = [
  { rotulo: "Novo produto", texto: "Toque em + Novo produto." },
  { rotulo: "Nome", campo: true, texto: "Digite o nome do produto." },
  { rotulo: "Preço de venda (R$)|Venda do copão (R$)|Venda da garrafa (R$)|Preço", campo: true, texto: "Ponha o preço que você cobra." },
  { rotulo: "Salvar produto", texto: "Agora toque em Salvar produto. Pronto!" },
];
const GUIA_SERVICO: PassoGuiado[] = [
  { rotulo: "Novo serviço", texto: "Toque em + Novo serviço." },
  { rotulo: "Nome do serviço", campo: true, texto: "Digite o nome do serviço." },
  { rotulo: "Preço (R$)", campo: true, texto: "Ponha o preço. Escolha também quanto tempo leva, logo acima." },
  { rotulo: "Salvar serviço", texto: "Agora toque em Salvar serviço. Pronto!" },
];

export const PERGUNTAS: PerguntaFrequente[] = [
  // ----- Salão -----
  { id: "fechar-conta", ramos: SALAO, href: "/contas", pergunta: "Como fecho a conta da cliente?", resposta: "Em Contas, toque em Fechar conta quando a cliente for pagar e escolha como ela pagou. O valor vai para os Relatórios.", botoes: ["Fechar conta"], palavras: ["fechar", "conta", "pagar", "pagamento", "receber", "finalizar", "atendimento", "terminou"] },
  { id: "conta-sem-horario", ramos: SALAO, href: "/contas", pergunta: "Chegou uma cliente sem horário. Como registro?", resposta: "Em Contas, toque em Nova conta. Ela serve para quem chegou sem horário marcado.", botoes: ["Nova conta"], palavras: ["encaixe", "avulso", "chegou", "sem horario", "sem marcar", "nova conta"] },
  { id: "pix-salao", ramos: SALAO, href: "/contas", pergunta: "Como a cliente paga no Pix com QR Code?", resposta: "Em Contas, toque em Fechar conta e escolha Pix: aparece o QR Code com o valor. Mostre a tela para a cliente ler com o app do banco, ou toque em Copiar Pix copia e cola. A chave Pix fica em Configurações.", botoes: ["Fechar conta"], palavras: ["pix", "qr", "qrcode", "copia e cola", "pagar"] },
  { id: "agendar", ramos: SALAO, href: "/agenda", pergunta: "Como marco um horário?", resposta: "Em Agenda, toque em Novo agendamento ou num horário livre. Escolha a cliente, o serviço, o dia e a hora, e salve.", botoes: ["Novo agendamento"], palavras: ["marcar", "agendar", "horario", "agendamento", "reservar", "hora"] },
  { id: "link-agendamento", ramos: SALAO, href: "/agenda", pergunta: "Como a cliente marca horário sozinha?", resposta: "Nas configurações da agenda fica o link de agendamento. Mande esse link para as clientes: elas marcam sozinhas, sem senha, nos serviços liberados para o link.", botoes: ["Configurações da agenda", "Link de agendamento"], palavras: ["link", "sozinha", "online", "site", "endereco", "pagina", "internet"] },
  { id: "lembrete", ramos: ["salao", "servicos"], href: "/agenda", pergunta: "Como funciona o lembrete de confirmação?", resposta: "Nas configurações da agenda, em Horas antes para lembrar confirmação, você escolhe com quantas horas de antecedência vem o lembrete.", botoes: ["Configurações da agenda"], palavras: ["lembrete", "lembrar", "confirmar", "confirmacao", "avisar", "aviso"] },
  { id: "cancelamento", ramos: ["salao", "servicos"], href: "/agenda", pergunta: "Como defino o prazo para cancelar sem cobrança?", resposta: "Nas configurações da agenda, em Horas mínimas para cancelamento sem cobrança, você diz até quantas horas antes dá para cancelar sem pagar.", botoes: ["Configurações da agenda"], palavras: ["cancelar", "cancelamento", "desmarcar", "prazo", "multa", "taxa"] },
  { id: "cadastrar-servico", guia: GUIA_SERVICO, ramos: ["salao", "servicos"], href: "/servicos", pergunta: "Como cadastro um serviço e o preço?", resposta: "Em Meus serviços e preços, toque em Novo serviço e ponha o nome, o preço e quanto tempo ele leva. A agenda usa esse tempo para achar os horários livres.", botoes: ["Novo serviço"], palavras: ["servico", "preco", "valor", "procedimento", "tempo", "duracao", "cadastrar", "mudar preco"] },
  { id: "servico-no-link", ramos: ["salao", "servicos"], href: "/servicos", pergunta: "Como escolho quais serviços aparecem no link?", resposta: "Em Meus serviços e preços, deixe Agendar pelo link marcado nos serviços que podem ser marcados pelo link. Desmarque nos que só você marca.", botoes: ["Agendar pelo link"], palavras: ["link", "aparecer", "esconder", "tirar", "online", "servico"] },
  { id: "foto-antes", ramos: SALAO, href: "/servicos", pergunta: "Como peço foto do cabelo antes de passar o preço?", resposta: "Em Meus serviços e preços, marque Foto antes no serviço. A cliente manda a foto antes de marcar, e você vê e responde o preço em Avaliações.", botoes: ["Foto antes"], palavras: ["foto", "cabelo", "avaliacao", "imagem", "orcamento", "antes"] },
  { id: "responder-avaliacao", ramos: SALAO, href: "/avaliacoes", pergunta: "Onde vejo as fotos que as clientes mandaram?", resposta: "Em Avaliações. Toque em Responder, veja as fotos e diga o valor. Enviar o valor abre o WhatsApp com a mensagem pronta para a cliente.", botoes: ["Responder", "Enviar o valor"], palavras: ["foto", "fotos", "avaliacao", "responder", "orcamento", "cabelo", "valor"] },
  { id: "tabela-de-precos", ramos: SALAO, href: "/tabela-de-servicos", pergunta: "Como mando a tabela de preços para a cliente?", resposta: "Em Mandar preços no WhatsApp fica a sua tabela de preços pronta para mandar pelo WhatsApp, como imagem, PDF ou link. No Início, em Mandar para a cliente, é só tocar em Copiar.", botoes: ["Enviar pelo WhatsApp"], palavras: ["tabela", "precos", "lista", "cardapio", "mandar", "enviar", "pdf"] },
  { id: "comidas-no-salao", ramos: SALAO, href: "/cardapio", pergunta: "Como ponho café, água e lanchinhos no cardápio?", resposta: "Em Comidas e bebidas você monta as comidas e bebidas que oferece no salão. Elas entram na conta da cliente.", palavras: ["cafe", "agua", "bebida", "lanchinho", "comida", "oferecer"] },
  { id: "registrar-fiado", ramos: SALAO, href: "/cobrancas", pergunta: "A cliente pagou o que devia. Como registro?", resposta: "Em Quem me deve, toque em Registrar pagamento e diga quanto e como foi pago.", botoes: ["Registrar pagamento"], palavras: ["fiado", "deve", "devendo", "pagou", "divida", "receber", "quitar"] },
  { id: "cobrar-whatsapp", ramos: SALAO, href: "/cobrancas", pergunta: "Como cobro uma cliente pelo WhatsApp?", resposta: "Em Quem me deve, toque em Cobrar no WhatsApp. Ele abre o WhatsApp com a mensagem de cobrança pronta. As vencidas ficam em vermelho.", botoes: ["Cobrar no WhatsApp"], palavras: ["cobrar", "cobranca", "devendo", "vencida", "atrasada", "mensagem"] },
  { id: "cadastrar-cliente", guia: GUIA_CLIENTE, ramos: SALAO, href: "/clientes", pergunta: "Como cadastro uma cliente?", resposta: "Em Clientes, toque em Novo cliente. Só o nome é obrigatório. Com o telefone, dá para chamar no WhatsApp com um toque.", botoes: ["Novo cliente"], palavras: ["cadastrar", "cliente", "nova", "adicionar", "telefone"] },
  { id: "achar-cliente", ramos: SALAO, href: "/clientes", pergunta: "Como acho uma cliente na lista?", resposta: "Em Clientes, use o campo Buscar: digite parte do nome, do telefone ou do e-mail.", botoes: ["Buscar"], palavras: ["achar", "procurar", "encontrar", "buscar", "lista", "cliente"] },
  { id: "aniversariantes", ramos: SALAO, href: "/marketing", pergunta: "Como vejo as aniversariantes do mês?", resposta: "Em Divulgação, toque em Aniversariantes. Aparece quem faz aniversário no mês, com a mensagem pronta no WhatsApp.", botoes: ["Aniversariantes"], palavras: ["aniversario", "aniversariante", "parabens", "mes"] },
  { id: "divulgar-servico", ramos: ["salao", "servicos"], href: "/marketing", pergunta: "Como faço uma arte para divulgar um serviço?", resposta: "Em Divulgação, toque em Divulgar. Ele monta a arte de um serviço ou de um horário que vagou, pronta para mandar.", botoes: ["Divulgar"], palavras: ["promocao", "arte", "divulgar", "post", "instagram", "desconto", "propaganda", "horario vago"] },
  { id: "novidade", ramos: SALAO, href: "/inicio", pergunta: "Como publico uma novidade para as clientes?", resposta: "Na tela Início, toque em Enviar novidade. Ela aparece por 24 horas na sua página de agendamento.", botoes: ["Enviar novidade"], palavras: ["novidade", "publicar", "aviso", "recado", "status"] },

  // ----- Serviços gerais -----
  { id: "agendar-servicos", ramos: ["servicos"], href: "/agenda", pergunta: "Como marco um horário?", resposta: "Em Agenda, toque em Novo agendamento ou num horário livre. Escolha o cliente, o serviço, o dia e a hora, e salve.", botoes: ["Novo agendamento"], palavras: ["marcar", "agendar", "horario", "agendamento", "reservar", "hora", "visita"] },
  { id: "link-servicos", ramos: ["servicos"], href: "/agenda", pergunta: "Como o cliente marca horário sozinho?", resposta: "Nas configurações da agenda fica o link de agendamento. Mande esse link para os clientes: eles marcam sozinhos, sem senha, nos serviços liberados para o link.", botoes: ["Configurações da agenda", "Link de agendamento"], palavras: ["link", "sozinho", "online", "site", "endereco", "pagina", "internet"] },

  // ----- Produtos e estoque (loja, depósito, lanchonete) -----
  { id: "cadastrar-produto", guia: GUIA_PRODUTO, ramos: COM_PRODUTOS, href: "/produtos", pergunta: "Como cadastro um produto?", resposta: "Em Produtos, toque em Novo produto. Ponha o nome e o preço, e se quiser a foto, o código de barras e quanto tem em estoque. Depois toque em Salvar produto.", botoes: ["Novo produto", "Salvar produto"], palavras: ["cadastrar", "produto", "novo", "item", "mercadoria", "adicionar", "colocar"] },
  { id: "produto-pelo-codigo", ramos: COM_PRODUTOS, href: "/produtos", pergunta: "Como cadastro um produto pelo código de barras?", resposta: "Em Produtos, toque em Ler código e aponte a câmera para o código. Produto novo abre o cadastro; o que já existe abre para editar.", botoes: ["Ler código"], palavras: ["codigo", "barras", "bipar", "camera", "ler", "leitor", "scanner"] },
  { id: "mudar-preco-produto", ramos: COM_PRODUTOS, href: "/produtos", pergunta: "Como mudo o preço de um produto?", resposta: "Em Produtos, toque em Editar no produto, mude o preço e toque em Salvar produto.", botoes: ["Editar", "Salvar produto"], palavras: ["mudar", "preco", "valor", "editar", "alterar", "produto"] },
  { id: "excluir-produto", ramos: COM_PRODUTOS, href: "/produtos", pergunta: "Como apago um produto?", resposta: "Em Produtos, toque em Editar no produto e, embaixo, em Excluir produto. Ele some da lista, da venda e do link. As vendas antigas continuam no histórico.", botoes: ["Editar", "Excluir produto"], palavras: ["apagar", "excluir", "tirar", "remover", "deletar", "produto"] },
  { id: "preco-por-quantidade", ramos: COM_PRODUTOS, href: "/produtos", pergunta: "Como faço preço de kit, tipo 2 por R$ 25?", resposta: "Em Produtos, toque em Editar no produto e use Preço por quantidade: ponha a quantidade e o preço de cada faixa. Na venda, o sistema cobra o preço da faixa sozinho.", botoes: ["Editar", "Preço por quantidade"], palavras: ["kit", "combo", "quantidade", "atacado", "leve", "pague", "faixa", "promocao"] },
  { id: "copao-combo", ramos: ["deposito", "comida"], href: "/produtos", pergunta: "Como cadastro um copão ou combo?", resposta: "Primeiro cadastre o que vai dentro, como a garrafa, o energético, o gelo e o copo. Depois, em Produtos, toque em Novo produto, escolha Copão / dose, ponha o nome e o preço e escolha o que vai dentro. Na venda, o estoque baixa dos itens de dentro.", botoes: ["Novo produto", "Copão / dose"], palavras: ["copao", "combo", "kit", "dose", "drink", "whisky", "ficha", "montar"] },
  { id: "ver-estoque", ramos: ["loja", "comida", "outro"], href: "/produtos", pergunta: "Como vejo o estoque dos produtos?", resposta: "Em Produtos, a coluna Estoque mostra quanto tem de cada um. No filtro, escolha Estoque baixo ou Sem estoque para ver o que está acabando.", botoes: ["Estoque baixo"], palavras: ["estoque", "quanto tem", "acabando", "faltando", "sem estoque", "baixo"] },
  { id: "mudar-estoque", ramos: ["loja", "comida", "outro"], href: "/produtos", pergunta: "Como mudo o estoque de um produto?", resposta: "Em Produtos, toque em Editar no produto, mude o número em Estoque e toque em Salvar produto. Combo não tem estoque próprio: ajuste o de cada produto de dentro.", botoes: ["Editar", "Estoque"], palavras: ["estoque", "mudar", "ajustar", "chegou", "repor", "entrada", "corrigir"] },
  { id: "ver-estoque-deposito", ramos: ["deposito"], href: "/deposito", pergunta: "Como vejo o estoque dos produtos?", resposta: "Em Depósito aparece o que tem agora de cada produto. Copão e combo não aparecem ali: o estoque deles é o dos produtos de dentro.", palavras: ["estoque", "quanto tem", "acabando", "faltando", "sem estoque", "baixo"] },
  { id: "entrada-deposito", ramos: ["deposito"], href: "/deposito", pergunta: "Chegou mercadoria. Como dou entrada no estoque?", resposta: "Em Depósito, toque em + Entrada de mercadoria, escolha o produto, diga quantos chegaram e de quem você comprou, e toque em Lançar entrada. Se tiver a nota em XML, use Entrada pela nota (XML).", botoes: ["+ Entrada de mercadoria", "Lançar entrada"], palavras: ["chegou", "entrada", "mercadoria", "compra", "fornecedor", "repor", "estoque", "nota", "xml"] },
  { id: "saida-deposito", ramos: ["deposito"], href: "/deposito", pergunta: "Quebrou ou venceu. Como tiro do estoque?", resposta: "Em Depósito, toque em − Saída, escolha o produto, quanto saiu e o motivo, e toque em Lançar saída.", botoes: ["− Saída", "Lançar saída"], palavras: ["saida", "tirar", "quebrou", "perda", "vencido", "estragou", "consumo", "estoque"] },
  { id: "inventario", ramos: ["deposito"], href: "/deposito", pergunta: "Como faço o inventário do mês?", resposta: "Em Depósito, em Inventário do mês, abra a folha de contagem, conte o que tem de cada produto e toque em Enviar a contagem. O sistema mostra o que sobrou ou faltou.", botoes: ["Inventário do mês", "Enviar a contagem"], palavras: ["inventario", "balanco", "contagem", "contar", "conferir", "mes"] },
  { id: "cascos", ramos: ["deposito"], href: "/deposito/cascos", pergunta: "Como anoto quem levou casco?", resposta: "Em Cascos, toque em Cliente levou casco, escolha o cliente e quantos levou. Quando devolver, toque em Cliente devolveu. Lembrar abre o WhatsApp para cobrar a devolução.", botoes: ["Cliente levou casco"], palavras: ["casco", "vasilhame", "garrafa", "vazio", "devolver", "devolveu", "garantia"] },
  { id: "contas-a-pagar", ramos: ["deposito"], href: "/deposito/contas-a-pagar", pergunta: "Como anoto um boleto ou despesa?", resposta: "Em Contas a pagar, toque em + Nova conta e ponha o valor e o vencimento. Quando pagar, toque em Paguei. Ali você vê o que falta pagar e o que sobra no mês.", botoes: ["+ Nova conta", "Paguei"], palavras: ["boleto", "despesa", "pagar", "conta", "fornecedor", "luz", "aluguel", "gasto"] },
  { id: "story-produto", ramos: ["loja", "outro"], href: "/produtos", precisa: ["/interesses"], pergunta: "Como crio um Story de um produto?", resposta: "Em Produtos, toque em 📸 Criar Story no produto. Escolha a foto e toque em 📲 Postar no Story ou Status. Quem tocar no link do Story aparece em Quem quer comprar.", botoes: ["📸 Criar Story", "📲 Postar no Story ou Status"], palavras: ["story", "stories", "status", "instagram", "divulgar", "postar", "arte", "foto"] },
  { id: "quem-quer-comprar", ramos: ["loja", "outro"], href: "/interesses", pergunta: "Onde vejo quem pediu um produto pelo link?", resposta: "Em Quem quer comprar aparece quem pediu pelo link ou pelo Story. Toque em Reservar para separar o produto e depois marque se vendeu ou não.", botoes: ["Reservar"], palavras: ["interesse", "pediu", "link", "story", "reservar", "encomenda", "quer comprar"] },

  // ----- Vendas e pagamento -----
  { id: "nova-venda", href: "/vendas", pergunta: "Como faço uma venda?", resposta: "Em Vendas, toque em Nova venda. Bipe o código ou procure o produto pelo nome e confira a quantidade. Escolha a forma de pagamento e toque em Finalizar venda.", botoes: ["Nova venda", "Finalizar venda"], palavras: ["venda", "vender", "vendi", "registrar", "passar", "cobrar", "caixa", "pdv"] },
  { id: "modo-balcao", href: "/vendas", ramos: COM_PRODUTOS, pergunta: "Como uso o caixa de balcão no computador?", resposta: "Na Nova venda, toque em Modo balcão. A busca fica sempre pronta: bipe ou digite o produto e dê Enter. Para voltar, toque em Tela simples.", botoes: ["Nova venda", "Modo balcão"], palavras: ["balcao", "computador", "notebook", "teclado", "atalho", "bipar", "leitor", "rapido"] },
  { id: "desconto", href: "/vendas", pergunta: "Como dou desconto numa venda?", resposta: "Na Nova venda, depois de pôr o produto, toque em Dar desconto no item e ponha o preço combinado.", botoes: ["Nova venda", "Dar desconto"], palavras: ["desconto", "abatimento", "baixar preco", "mais barato", "combinado"] },
  { id: "venda-fiado", ramos: FORA_DO_SALAO, href: "/vendas", pergunta: "Como vendo fiado?", resposta: "Na Nova venda, escolha Fiado na forma de pagamento e o cliente. O valor fica em Quem me deve até ele pagar.", botoes: ["Nova venda", "Fiado"], palavras: ["fiado", "pendurar", "depois", "prazo", "anotar", "caderneta"] },
  { id: "venda-entrega", href: "/vendas", precisa: ["/entregas"], pergunta: "Como faço uma venda para entregar?", resposta: "Na Nova venda, em Como o cliente recebe?, escolha Entrega e ponha o endereço. Depois acompanhe em Entregas.", botoes: ["Nova venda", "Entrega"], palavras: ["entrega", "entregar", "delivery", "motoboy", "endereco", "levar"] },
  { id: "pix-venda", ramos: FORA_DO_SALAO, href: "/vendas", pergunta: "Como recebo no Pix com QR Code?", resposta: "Na Nova venda, escolha Pix na forma de pagamento: aparece o QR Code com o valor. Mostre a tela para o cliente ler com o app do banco, ou toque em Copiar Pix copia e cola. A chave Pix fica em Configurações.", botoes: ["Nova venda", "Pix"], palavras: ["pix", "qr", "qrcode", "copia e cola", "pagar", "receber"] },
  { id: "historico-vendas", href: "/vendas", pergunta: "Onde vejo as vendas que já fiz?", resposta: "Em Vendas, embaixo, fica o Histórico de vendas com tudo o que já foi vendido.", botoes: ["Histórico de vendas"], palavras: ["historico", "vendas", "feitas", "ontem", "anteriores", "lista"] },

  // ----- Comandas, pedido pelo site, cozinha e entregas -----
  { id: "abrir-comanda", href: "/comandas", pergunta: "Como abro uma comanda?", resposta: "Em Comandas, toque em Abrir comanda para uma mesa ou cliente. Depois bipe ou procure o produto pelo nome e vá pondo os pedidos.", botoes: ["Abrir comanda"], palavras: ["comanda", "mesa", "abrir", "pedido", "lancar", "anotar"] },
  { id: "fechar-comanda", href: "/comandas", pergunta: "Como fecho a comanda?", resposta: "Quando o cliente for pagar, escolha a forma de pagamento e toque em Fechar comanda. No Pix aparece o QR Code. Se ele for pagar depois, feche no fiado: vai para Quem me deve.", botoes: ["Fechar comanda"], palavras: ["fechar", "comanda", "conta", "pagar", "mesa", "receber"] },
  { id: "dividir-conta", href: "/comandas", pergunta: "Como divido a conta da mesa?", resposta: "Na comanda, toque em Dividir a conta. Divide o total por pessoas ou deixa cada um puxar o que pediu, e mostra quanto cada um paga.", botoes: ["Dividir a conta"], palavras: ["dividir", "rachar", "separar", "pessoas", "conta", "mesa"] },
  { id: "pedido-pelo-site", href: "/pedidos-online", pergunta: "Como o cliente faz o pedido pelo site?", resposta: "No menu, toque em Pedidos pelo site, marque Receber pedidos pelo site e toque em Salvar. Mande o link, que leva o nome da sua loja, pelo WhatsApp ou imprima o QR Code. O cliente manda o pedido pronto no seu WhatsApp, e ele aparece em Comandas ou em Entregas com o selo Pelo site.", botoes: ["Salvar"], palavras: ["site", "online", "link", "qr", "qrcode", "cardapio", "pedido", "celular", "mesa", "delivery"] },
  { id: "cozinha", href: "/cozinha", pergunta: "Como a cozinha vê os pedidos?", resposta: "Em Cozinha aparecem os pedidos para preparar, do mais antigo para o mais novo. Toque em Pronto quando terminar.", botoes: ["Pronto"], palavras: ["cozinha", "preparar", "pronto", "chapeiro", "pedido", "fila"] },
  { id: "entregas", href: "/entregas", pergunta: "Onde acompanho as entregas?", resposta: "Em Entregas aparecem os pedidos que estão sendo preparados, os prontos esperando motoboy e os que já saíram. Entregou, feche: escolha como recebeu.", palavras: ["entrega", "motoboy", "delivery", "saiu", "atrasado", "acompanhar", "entregue"] },
  { id: "taxa-por-bairro", href: "/pedidos-online", pergunta: "Como cobro taxa de entrega por bairro?", resposta: "Em Pedidos pelo site, na parte Entrega, toque em Adicionar bairro e ponha a taxa de cada um. O cliente escolhe o bairro e a taxa entra sozinha no total. Ali também ficam o pedido mínimo e a hora de abrir e fechar.", botoes: ["+ Adicionar bairro", "Salvar"], palavras: ["taxa", "bairro", "entrega", "frete", "minimo", "horario", "fechado", "aberto", "funcionamento", "idade", "18"] },
  { id: "motoboy-no-mapa", href: "/entregas", pergunta: "Como vejo onde o motoboy está?", resposta: "No link da entrega, o motoboy toca em Mostrar onde estou. Em Entregas, o pedido a caminho mostra o mapa com o lugar dele. Some quando ele toca em Entreguei.", botoes: ["Mostrar onde estou"], palavras: ["motoboy", "mapa", "onde", "localizacao", "rastrear", "gps", "entregador"] },
  { id: "relatorio-de-entregas", href: "/entregas/relatorio", pergunta: "Quanto tempo o motoboy demorou?", resposta: "Em Entregas, toque em Relatório. Mostra quantas entregas cada motoboy fez, a média de tempo na rua e a mais demorada. Escolha Hoje, Ontem, 7 dias ou Este mês.", botoes: ["Hoje", "7 dias"], palavras: ["relatorio", "tempo", "demorou", "motoboy", "entregas", "media", "entregador"] },
  { id: "criar-cardapio-arte", ramos: ["comida"], href: "/marketing", pergunta: "Como faço a arte do meu cardápio?", resposta: "Em Divulgação, toque em Criar Cardápio. Ele monta a imagem do cardápio com os produtos cadastrados.", botoes: ["Criar Cardápio"], palavras: ["cardapio", "arte", "imagem", "menu", "divulgar", "lista de precos"] },
  { id: "promocao", ramos: COM_PRODUTOS, href: "/marketing", pergunta: "Como faço uma arte de promoção?", resposta: "Em Divulgação, toque em Criar Promoção e monte a arte com preço, foto e frase de destaque.", botoes: ["Criar Promoção"], palavras: ["promocao", "arte", "divulgar", "post", "instagram", "desconto", "propaganda", "oferta"] },

  // ----- Caixa (todos que recebem no balcão) -----
  { id: "abrir-caixa", href: "/caixa", pergunta: "Como abro o caixa?", resposta: "Em Caixa, toque em Abrir caixa e diga quanto tem de troco na gaveta.", botoes: ["Abrir caixa"], palavras: ["abrir", "caixa", "troco", "comecar", "dia", "gaveta"] },
  { id: "fechar-caixa", href: "/caixa", pergunta: "Como fecho o caixa no fim do dia?", resposta: "Em Caixa, toque em Fechar caixa e conte o dinheiro da gaveta. O sistema mostra se sobrou ou faltou dinheiro.", botoes: ["Fechar caixa"], palavras: ["fechar", "caixa", "fim", "dia", "contar", "gaveta", "sobrou", "faltou"] },
  { id: "retirada", href: "/caixa", pergunta: "Como tiro dinheiro do caixa?", resposta: "Em Caixa, toque em Tirei dinheiro do caixa. Serve para dinheiro que sai da gaveta, como pagar um fornecedor ou levar ao banco.", botoes: ["Tirei dinheiro do caixa"], palavras: ["tirar", "retirar", "retirada", "sangria", "sair", "fornecedor", "banco", "dinheiro"] },
  { id: "entrada", href: "/caixa", pergunta: "Como ponho mais dinheiro no caixa?", resposta: "Em Caixa, toque em Pus dinheiro no caixa. Serve para dinheiro que entra sem ser venda, como mais troco.", botoes: ["Pus dinheiro no caixa"], palavras: ["entrada", "colocar", "por", "troco", "dinheiro", "suprimento"] },
  { id: "caixa-obrigatorio", href: "/caixa", pergunta: "Por que o sistema pede para abrir o caixa?", resposta: "Quando Só vender com o caixa aberto está ligado, as telas onde você recebe pedem para abrir o caixa antes. Dá para desligar isso na tela do Caixa.", botoes: ["Só vender com o caixa aberto"], palavras: ["pede", "obrigatorio", "trancado", "bloqueado", "desligar", "nao deixa"] },
  { id: "historico-caixa", href: "/caixa/historico", via: "/caixa", pergunta: "Onde vejo os caixas dos outros dias?", resposta: "Na tela do Caixa, toque em Histórico. Cada caixa fechado fica guardado ali, com o que entrou, o que saiu e a conta do dinheiro.", botoes: ["Histórico"], palavras: ["historico", "ontem", "outros dias", "anteriores", "passado"] },

  // ----- Quem me deve e clientes (fora do salão) -----
  { id: "registrar-pagamento-fiado", ramos: FORA_DO_SALAO, href: "/cobrancas", pergunta: "O cliente pagou o fiado. Como registro?", resposta: "Em Quem me deve, toque em Registrar pagamento e diga quanto e como foi pago. No Pix aparece o QR Code com o valor.", botoes: ["Registrar pagamento"], palavras: ["fiado", "deve", "devendo", "pagou", "divida", "receber", "quitar", "caderneta"] },
  { id: "cobrar-whatsapp-geral", ramos: FORA_DO_SALAO, href: "/cobrancas", pergunta: "Como cobro um cliente pelo WhatsApp?", resposta: "Em Quem me deve, toque em Cobrar no WhatsApp. Ele abre o WhatsApp com a mensagem de cobrança pronta. As vencidas ficam em vermelho.", botoes: ["Cobrar no WhatsApp"], palavras: ["cobrar", "cobranca", "devendo", "vencida", "atrasada", "mensagem"] },
  { id: "cadastrar-cliente-geral", guia: GUIA_CLIENTE, ramos: FORA_DO_SALAO, href: "/clientes", pergunta: "Como cadastro um cliente?", resposta: "Em Clientes, toque em Novo cliente. Só o nome é obrigatório. Com o telefone, dá para chamar no WhatsApp com um toque.", botoes: ["Novo cliente"], palavras: ["cadastrar", "cliente", "novo", "adicionar", "telefone"] },
  { id: "achar-cliente-geral", ramos: FORA_DO_SALAO, href: "/clientes", pergunta: "Como acho um cliente na lista?", resposta: "Em Clientes, use o campo Buscar: digite parte do nome, do telefone ou do e-mail.", botoes: ["Buscar"], palavras: ["achar", "procurar", "encontrar", "buscar", "lista", "cliente"] },

  // ----- Relatórios e configurações (todos) -----
  { id: "quanto-ganhei", href: "/relatorios", pergunta: "Onde vejo quanto vendi no mês?", resposta: "Em Relatórios, escolha o período e veja quanto vendeu, quanto já recebeu e quanto falta receber.", botoes: ["Período"], palavras: ["ganhei", "faturei", "faturamento", "lucro", "quanto", "mes", "semana", "relatorio", "recebi", "vendi"] },
  { id: "mais-vendido-relatorio", ramos: COM_PRODUTOS, href: "/relatorios", pergunta: "Onde vejo o produto que mais vende?", resposta: "Em Relatórios, escolha o período e veja Produtos mais vendidos. O primeiro da lista é o campeão.", botoes: ["Período", "Produtos mais vendidos"], palavras: ["mais vendido", "campeao", "sai mais", "vende mais", "ranking", "melhor"] },
  { id: "mudar-pix", href: "/configuracoes", pergunta: "Onde cadastro a minha chave Pix?", resposta: "Em Configurações, na parte Pix da loja. Com ela salva, o QR Code do Pix aparece na hora de receber. Só o Dono da loja pode mudar a chave Pix.", botoes: ["Pix da loja"], palavras: ["pix", "chave", "qr", "qrcode", "cadastrar", "mudar"] },
  { id: "mudar-whatsapp", href: "/configuracoes", pergunta: "Como mudo o WhatsApp da loja?", resposta: "Em Configurações, em WhatsApp da loja, ponha o número e toque em Salvar WhatsApp. Com ele salvo, o botão para falar com você aparece nas páginas da loja.", botoes: ["WhatsApp da loja"], palavras: ["whatsapp", "numero", "telefone", "contato", "mudar"] },
  { id: "mudar-nome", href: "/configuracoes", pergunta: "Como mudo o nome da loja?", resposta: "Em Configurações, em Nome da loja. É o nome que aparece no sistema e nas suas páginas. Só o Dono da loja pode mudar.", botoes: ["Nome da loja"], palavras: ["nome", "salao", "loja", "mudar", "trocar"] },
  { id: "modo-escuro", href: "/configuracoes", pergunta: "Como deixo a tela escura?", resposta: "Em Configurações, em Aparência, escolha o modo claro ou o escuro. Vale para este aparelho.", botoes: ["Aparência"], palavras: ["escuro", "claro", "tema", "aparencia", "noturno", "cor"] },
];

// Perguntas que aparecem como sugestão antes de digitar, por ramo (só entram as que a loja tem).
export const SUGESTOES: Record<Ramo, string[]> = {
  salao: ["fechar-conta", "link-agendamento", "foto-antes", "fechar-caixa", "mudar-pix"],
  servicos: ["agendar-servicos", "link-servicos", "nova-venda", "fechar-caixa", "mudar-pix"],
  loja: ["cadastrar-produto", "nova-venda", "story-produto", "venda-fiado", "fechar-caixa"],
  deposito: ["nova-venda", "entrada-deposito", "copao-combo", "cascos", "venda-entrega"],
  comida: ["abrir-comanda", "fechar-comanda", "pedido-pelo-site", "cadastrar-produto", "fechar-caixa"],
  outro: ["cadastrar-produto", "nova-venda", "fechar-caixa", "mudar-pix"],
};

// Dicas do "?" que só valem quando a loja tem certa coisa (as telas Início, Divulgação e Caixa são de vários ramos).
const DICA_SO_SE: Record<string, (ramo: Ramo, telas: Set<string>) => boolean> = {
  "inicio-agendar": (_r, t) => t.has("/agenda"),
  "inicio-novidade": (r) => r === "salao",
  "inicio-mandar": (r) => r === "salao",
  "inicio-venda": (_r, t) => t.has("/vendas"),
  "mkt-promocao": (r) => COM_PRODUTOS.includes(r),
  "mkt-cardapio": (r) => r === "comida",
  "mkt-aniversariantes": (r) => r === "salao",
};

// Palavras de outro ramo que não podem aparecer nas respostas (mesma trava do tour e do menu).
export const FORA_DO_RAMO: Record<Ramo, RegExp | null> = {
  salao: /comanda|lanche[^z]|pratos|nova venda|produto|c[oó]digo de barras|copão|casco/i,
  loja: /agend|horári|comanda|cardápio|serviço|aniversariante|copão|casco/i,
  deposito: /agend|horári|cardápio|serviço|aniversariante|Story|cozinha/i,
  comida: /agend|horári|Story|aniversariante|serviço|casco/i,
  servicos: /comanda|cardápio|Story|copão|casco|aniversariante/i,
  outro: null,
};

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
  ["mudar", "mudo", "muda", "trocar", "alterar", "altero", "editar", "edito"],
  ["cadastrar", "cadastra", "cadastro", "adicionar", "incluir", "criar", "cria", "crio", "colocar"],
  ["produto", "produtos", "mercadoria", "item", "itens"],
  ["story", "stories", "storie"],
  ["entrega", "entregar", "delivery", "tele"],
  ["casco", "cascos", "vasilhame", "vasilhames"],
  ["boleto", "boletos", "despesa", "despesas"],
  ["vender", "vendo", "venda", "vendas"],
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

type RespostaComChaves = RespostaDaDuvida & { chaves: string[] };

const limpo = (ramo: Ramo, texto: string) => !FORA_DO_RAMO[ramo] || !FORA_DO_RAMO[ramo]!.test(texto);

// Junta tudo o que a loja pode perguntar: perguntas frequentes, tour e dicas do "?", só das telas do menu desta loja.
export function respostasDaLoja(menu: TelaDoMenu[], passos: PassoDoTour[], ramo: Ramo, ajudaDasTelas: Record<string, DicaDeAjuda[]>): RespostaComChaves[] {
  const rotulos = new Map(menu.map((t) => [t.href, t.rotulo]));
  const telas = new Set(rotulos.keys());
  const caminhoAte = (href: string) => (rotulos.has(href) ? ["Menu", rotulos.get(href)!] : ["Menu"]);

  const lista: RespostaComChaves[] = [];
  for (const f of PERGUNTAS) {
    if (f.ramos && !f.ramos.includes(ramo)) continue;
    const entrada = telas.has(f.href) ? f.href : f.via && telas.has(f.via) ? f.via : null;
    if (!entrada || (f.precisa ?? []).some((h) => !telas.has(h))) continue;
    lista.push({ id: f.id, pergunta: f.pergunta, resposta: f.resposta, href: f.href, caminho: [...caminhoAte(entrada), ...(f.botoes ?? [])], chaves: [f.pergunta, ...f.palavras], passos: f.guia ?? passosDosBotoes(f.botoes ?? []) });
  }
  for (const p of passos) {
    if (p.id === "fim" || !telas.has(p.href)) continue;
    const texto = [p.texto, p.dica && limpo(ramo, p.dica) ? p.dica : null].filter(Boolean).join(" ");
    const nome = rotulos.get(p.href) ?? p.titulo;
    if (limpo(ramo, `${nome} ${texto}`)) lista.push({ id: `tela-${p.id}`, pergunta: `Para que serve ${nome}?`, resposta: texto, href: p.href, caminho: caminhoAte(p.href), chaves: [nome, p.titulo] });
  }
  for (const [href, dicas] of Object.entries(ajudaDasTelas)) {
    if (!telas.has(href)) continue;
    for (const d of dicas) {
      const so = DICA_SO_SE[d.alvo];
      if ((so && !so(ramo, telas)) || !limpo(ramo, `${d.titulo} ${d.texto}`)) continue;
      lista.push({ id: `dica-${d.alvo}`, pergunta: d.titulo, resposta: d.texto, href, caminho: [...caminhoAte(href), d.titulo], chaves: [d.titulo], passos: [{ rotulo: d.titulo, alvo: d.alvo, texto: d.texto }] });
    }
  }
  return lista;
}

// Palavras que sozinhas não dizem o assunto ("trocar senha" não é "trocar preço"): contam, mas não bastam.
const FRACAS = new Set(palavrasDe("mudar mudo muda trocar alterar altero editar edito cadastrar cadastra cadastro adicionar incluir criar cria crio colocar ver vejo achar acho fazer faco usar uso quanto"));

// Quanto cada pergunta combina com a busca (0 = nada). Perguntas e palavras pesam mais que o texto da resposta.
function notaDe(busca: string[], chaves: string[], corpo: string[]): { nota: number; cobertura: number } {
  let nota = 0;
  let achadas = 0;
  let forte = false;
  for (const b of busca) {
    const naChave = Math.max(0, ...chaves.map((c) => combina(b, c)));
    const noCorpo = Math.max(0, ...corpo.map((c) => combina(b, c)));
    const n = Math.max(naChave * 2, noCorpo * 0.6);
    if (n > 0) {
      achadas++;
      if (!FRACAS.has(b)) forte = true;
    }
    nota += n;
  }
  if (!forte && busca.some((b) => !FRACAS.has(b))) return { nota: 0, cobertura: 0 };
  return { nota, cobertura: busca.length ? achadas / busca.length : 0 };
}

// Procura a pergunta nas respostas da loja e devolve as melhores (até 3). Lista vazia = não achou no manual.
// telaAtual: a tela em que a pessoa está. Respostas dela ganham um empurrãozinho no empate ("como cadastro?" em Produtos).
export function buscarDuvida(pergunta: string, respostas: RespostaComChaves[], maximo = 3, telaAtual?: string): RespostaDaDuvida[] {
  const busca = [...new Set(palavrasDe(pergunta))];
  if (busca.length === 0) return [];

  const notas = respostas.map((r, ordem) => {
    const { nota, cobertura } = notaDe(busca, [...new Set(r.chaves.flatMap(palavrasDe))], [...new Set(palavrasDe(r.resposta))]);
    // Pergunta frequente vem antes do texto geral da tela quando empatam.
    const extra = r.id.startsWith("tela-") || r.id.startsWith("dica-") ? 0 : 0.3;
    const daTela = telaAtual && r.href === telaAtual ? 0.8 : 0;
    return { r, nota: nota > 0 ? nota + extra * cobertura * busca.length + daTela : 0, cobertura, ordem };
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
    saida.push({ id: r.id, pergunta: r.pergunta, resposta: r.resposta, href: r.href, caminho: r.caminho, passos: r.passos });
  }
  return saida;
}

// Sugestões do ramo que a loja tem.
export function sugestoesDaLoja(ramo: Ramo, respostas: RespostaDaDuvida[]): RespostaDaDuvida[] {
  return SUGESTOES[ramo].map((id) => respostas.find((r) => r.id === id)).filter((r): r is RespostaDaDuvida => !!r);
}

// ---------- Consultas da loja (dados de verdade, sem IA) ----------
// Cada consulta chama a API da própria loja com o login de quem está usando. A API já confere a empresa e o
// módulo (trava por empresa); aqui a consulta só aparece se a tela dela está no menu desta loja (trava por ramo e função).
// O resultado só aparece na tela: não fica guardado e não vai para nenhum serviço de fora.

export type IdDaConsulta = "vendas-hoje" | "vendas-semana" | "vendas-mes" | "mais-vendido" | "quem-me-deve" | "estoque-baixo" | "agenda-hoje";

export interface Consulta {
  id: IdDaConsulta;
  titulo: string;
  tela: string; // tela que a loja precisa ter no menu (e para onde "Ver mais" leva)
  palavras: string[];
}

export const CONSULTAS: Consulta[] = [
  { id: "vendas-hoje", titulo: "Quanto vendi hoje?", tela: "/relatorios", palavras: ["vendi", "vendas", "faturei", "ganhei", "entrou", "hoje", "dia"] },
  { id: "vendas-semana", titulo: "Quanto vendi nos últimos 7 dias?", tela: "/relatorios", palavras: ["vendi", "vendas", "faturei", "ganhei", "entrou", "semana", "7 dias"] },
  { id: "vendas-mes", titulo: "Quanto vendi neste mês?", tela: "/relatorios", palavras: ["vendi", "vendas", "faturei", "ganhei", "faturamento", "entrou", "mes"] },
  { id: "mais-vendido", titulo: "O que mais vendeu neste mês?", tela: "/relatorios", palavras: ["mais vendido", "campeao", "sai mais", "vende mais", "vendeu mais", "ranking", "top"] },
  { id: "quem-me-deve", titulo: "Quem me deve?", tela: "/cobrancas", palavras: ["deve", "devendo", "fiado", "divida", "receber", "pendurado", "caderneta", "devedores"] },
  { id: "estoque-baixo", titulo: "O que está acabando no estoque?", tela: "/produtos", palavras: ["estoque", "acabando", "baixo", "faltando", "acabou", "repor", "comprar"] },
  { id: "agenda-hoje", titulo: "Quem eu atendo hoje?", tela: "/agenda", palavras: ["atendo", "agenda", "horarios", "marcados", "agendamentos", "hoje", "clientes"] },
];

// Assunto de cada consulta: sem uma destas palavras, não é consulta (ex.: "hoje" sozinho não basta).
const ASSUNTO: Record<IdDaConsulta, string[]> = {
  "vendas-hoje": ["vendi", "vendeu", "faturei", "ganhei", "faturamento", "entrou"],
  "vendas-semana": ["vendi", "vendeu", "faturei", "ganhei", "faturamento", "entrou"],
  "vendas-mes": ["vendi", "vendeu", "faturei", "ganhei", "faturamento", "entrou"],
  "mais-vendido": ["campeao", "mais", "ranking", "top"],
  "quem-me-deve": ["deve", "devendo", "fiado", "divida", "pendurado", "caderneta", "devedores"],
  "estoque-baixo": ["estoque", "acabando", "acabou", "faltando", "repor"],
  "agenda-hoje": ["atendo", "agenda", "marcados", "agendamentos", "horarios"],
};

export function consultasDaLoja(menu: TelaDoMenu[]): Consulta[] {
  const telas = new Set(menu.map((t) => t.href));
  return CONSULTAS.filter((c) => telas.has(c.tela));
}

// A consulta que a pergunta pede, se pedir uma. "Quanto vendi" sem dia vai para o mês.
export function acharConsulta(pergunta: string, consultas: Consulta[]): Consulta | null {
  const busca = [...new Set(palavrasDe(pergunta))];
  if (busca.length === 0) return null;
  let melhor: { c: Consulta; nota: number } | null = null;
  for (const c of consultas) {
    const temAssunto = busca.some((b) => ASSUNTO[c.id].some((a) => combina(b, a) >= 1));
    if (!temAssunto) continue;
    const { nota } = notaDe(busca, [...new Set([c.titulo, ...c.palavras].flatMap(palavrasDe))], []);
    const desempate = c.id === "vendas-mes" ? 0.1 : 0;
    if (nota >= 1.6 && (!melhor || nota + desempate > melhor.nota)) melhor = { c, nota: nota + desempate };
  }
  return melhor?.c ?? null;
}

// Endereço da API (dentro de /api/empresas/{id}) de cada consulta. hojeLocal = AAAA-MM-DD no aparelho.
export function enderecoDaConsulta(id: IdDaConsulta, hojeLocal: string): string {
  switch (id) {
    case "vendas-hoje": return "/relatorios/resumo?periodo=hoje";
    case "vendas-semana": return "/relatorios/resumo?periodo=semana";
    case "vendas-mes": return "/relatorios/resumo?periodo=mes";
    case "mais-vendido": return "/relatorios/vendas?periodo=mes";
    case "quem-me-deve": return "/contas-receber";
    case "estoque-baixo": return "/produtos";
    case "agenda-hoje": return `/agendamentos?inicio=${hojeLocal}&fim=${hojeLocal}`;
  }
}

export interface ResultadoDaConsulta {
  titulo: string;
  linhas: string[];
  vazio?: boolean;
}

const reais = (v: unknown) => `R$ ${(Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const vezes = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const lista = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
const texto = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

// Transforma a resposta da API em frases curtas. ramo muda "produto" por "serviço" no salão.
export function lerConsulta(id: IdDaConsulta, dados: unknown, ramo: Ramo): ResultadoDaConsulta {
  const d = (dados ?? {}) as Record<string, unknown>;
  const titulo = CONSULTAS.find((c) => c.id === id)!.titulo;
  if (id === "vendas-hoje" || id === "vendas-semana" || id === "vendas-mes") {
    const qtd = Number(d.quantidadeVendas) || 0;
    const quando = id === "vendas-hoje" ? "hoje" : id === "vendas-semana" ? "nos últimos 7 dias" : "neste mês";
    if (qtd === 0 && !(Number(d.totalRecebido) > 0)) return { titulo, linhas: [`Nenhuma venda ${quando} até agora.`], vazio: true };
    const linhas = [`Você vendeu ${reais(d.totalVendido)} ${quando}, em ${vezes(qtd, "venda", "vendas")}.`, `Recebeu ${reais(d.totalRecebido)} no período.`];
    if (Number(d.faltaReceber) > 0) linhas.push(`Falta receber ${reais(d.faltaReceber)} no fiado, somando todos os dias.`);
    return { titulo, linhas };
  }
  if (id === "mais-vendido") {
    const itens = ramo === "salao" ? lista(d.servicosMaisFeitos).map((s) => ({ nome: texto(s.servicoNome), qtd: Number(s.quantidade) || 0, total: s.totalVendido })) : lista(d.produtosMaisVendidos).map((p) => ({ nome: texto(p.produtoNome), qtd: Number(p.quantidade) || 0, total: p.totalVendido }));
    if (itens.length === 0) return { titulo, linhas: ["Nada vendido neste mês ainda."], vazio: true };
    return { titulo, linhas: itens.slice(0, 5).map((i, n) => `${n + 1}. ${i.nome}: ${vezes(i.qtd, ramo === "salao" ? "vez" : "unidade", ramo === "salao" ? "vezes" : "unidades")}, ${reais(i.total)}`) };
  }
  if (id === "quem-me-deve") {
    const abertas = lista(dados).filter((c) => texto(c.status).toUpperCase() !== "PAGO" && Number(c.valorPendente) > 0);
    if (abertas.length === 0) return { titulo, linhas: ["Ninguém está devendo agora. 🎉"], vazio: true };
    const porCliente = new Map<string, { total: number; vencida: boolean }>();
    for (const c of abertas) {
      const nome = texto(c.clienteNome) || "Sem nome";
      const atual = porCliente.get(nome) ?? { total: 0, vencida: false };
      porCliente.set(nome, { total: atual.total + (Number(c.valorPendente) || 0), vencida: atual.vencida || texto(c.status).toUpperCase() === "VENCIDO" });
    }
    const ordem = [...porCliente.entries()].sort((a, b) => b[1].total - a[1].total);
    const total = ordem.reduce((s, [, v]) => s + v.total, 0);
    const linhas = [`${vezes(ordem.length, "pessoa deve", "pessoas devem")} ${reais(total)} no total.`, ...ordem.slice(0, 5).map(([nome, v]) => `${nome}: ${reais(v.total)}${v.vencida ? " (vencido)" : ""}`)];
    if (ordem.length > 5) linhas.push(`E mais ${ordem.length - 5} em Quem me deve.`);
    return { titulo, linhas };
  }
  if (id === "estoque-baixo") {
    const produtos = lista(dados).filter((p) => p.ativo !== false && !p.ehCombo && Number(p.estoque) <= Math.max(0, Number(p.estoqueMinimo) || 0));
    if (produtos.length === 0) return { titulo, linhas: ["Nada acabando: todos estão acima do estoque mínimo."], vazio: true };
    const ordem = produtos.sort((a, b) => Number(a.estoque) - Number(b.estoque));
    const linhas = ordem.slice(0, 8).map((p) => `${texto(p.nome)}: ${Number(p.estoque) <= 0 ? "acabou" : `restam ${Number(p.estoque)}`}${Number(p.estoqueMinimo) > 0 ? ` (mínimo ${Number(p.estoqueMinimo)})` : ""}`);
    if (ordem.length > 8) linhas.push(`E mais ${ordem.length - 8} em Produtos, no filtro Estoque baixo.`);
    return { titulo, linhas };
  }
  // agenda-hoje
  const marcados = lista(dados).filter((a) => !/cancel/i.test(texto(a.status)));
  if (marcados.length === 0) return { titulo, linhas: ["Nenhum horário marcado para hoje."], vazio: true };
  const hora = (v: unknown) => {
    const dt = new Date(texto(v));
    // A agenda guarda a hora do relógio da loja (lida em UTC, igual à tela da Agenda).
    return Number.isNaN(dt.getTime()) ? "" : `${String(dt.getUTCHours()).padStart(2, "0")}:${String(dt.getUTCMinutes()).padStart(2, "0")}`;
  };
  const linhas = [`${vezes(marcados.length, "horário marcado", "horários marcados")} hoje.`, ...marcados.slice(0, 8).map((a) => `${hora(a.dataHora)} ${texto(a.clienteNome)}${a.servicoNome ? `, ${texto(a.servicoNome)}` : ""}`.trim())];
  if (marcados.length > 8) linhas.push(`E mais ${marcados.length - 8} na Agenda.`);
  return { titulo, linhas };
}

// ---------- Ajuda com IA (quando a loja tem a chave da DeepSeek no servidor) ----------
// O site manda para o servidor só a pergunta e este manual (como usar o sistema). O servidor tira da pergunta
// CPF, telefone, e-mail e nomes de clientes antes de mandar para a IA. Os dados da loja nunca vão para a IA.

export interface TrechoParaIa {
  id: string;
  pergunta: string;
  resposta: string;
  caminho: string;
}

export function manualParaIa(respostas: RespostaDaDuvida[]): TrechoParaIa[] {
  const vistos = new Set<string>();
  const saida: TrechoParaIa[] = [];
  for (const r of respostas) {
    if (vistos.has(r.id)) continue;
    vistos.add(r.id);
    saida.push({ id: r.id, pergunta: r.pergunta, resposta: r.resposta, caminho: r.caminho.join(" > ") });
  }
  return saida.slice(0, 150);
}

export interface RespostaDaAjudaIa {
  ligada: boolean;
  limite?: boolean;
  erro?: boolean;
  texto?: string;
  ids?: string[];
  consulta?: string | null;
  naoSei?: boolean;
  restantes?: number;
}

// Mensagem pronta para o suporte do NexoGestão no WhatsApp, quando a assistente não sabe a resposta.
export function mensagemParaOSuporte(nomeDaLoja: string | null | undefined, pergunta: string): string {
  const loja = nomeDaLoja ? ` (loja ${nomeDaLoja})` : "";
  return `Oi! Uso o NexoGestão${loja} e tenho uma dúvida: ${pergunta.trim().slice(0, 300)}`;
}

// ---------- Jeito de falar da assistente (com ou sem IA) ----------
// Fala como uma atendente simpática, em frases curtas, variando as palavras para não soar robótica.
// Ela se apresenta como a assistente do NexoGestão e nunca diz que é uma pessoa.

const escolher = (lista: string[], n: number) => lista[Math.abs(n) % lista.length];

export function saudacao(nome: string | null, hora: number): string {
  const periodo = hora < 5 ? "Oi" : hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite";
  const quem = nome ? `, ${nome}` : "";
  return `${periodo}${quem}! Eu sou a assistente do NexoGestão 😊 Pode me perguntar do seu jeito: eu te explico como fazer as coisas no sistema ou dou uma olhada nos números da sua loja.`;
}

const ABERTURAS = ["Claro!", "É bem simples:", "Te explico, é rapidinho:", "Boa pergunta!", "Vamos lá:", "Fácil:"];
const CONVITES = ["Quer que eu te leve até lá?", "Posso te mostrar onde fica?", "Quer ir direto para essa tela?"];
const ANTES_DA_CONSULTA = ["Dei uma olhada aqui na sua loja:", "Acabei de conferir pra você:", "Olha só o que eu encontrei:"];
const NAO_ACHEI = [
  "Hmm, essa eu não encontrei no manual 😕 Me conta de outro jeito? Pode ser o nome da tela ou do botão.",
  "Não achei essa resposta aqui. Tenta com outras palavras, ou chama o suporte no WhatsApp que a gente te ajuda.",
  "Essa eu fiquei devendo 😅 Tenta perguntar de outro jeito, ou fala com o suporte pelo WhatsApp.",
];
const TALVEZ = ["Se não for isso, talvez seja uma destas:", "Ou você quis dizer:", "Também pode ser:"];

export const fala = {
  abertura: (n: number) => escolher(ABERTURAS, n),
  convite: (n: number) => escolher(CONVITES, n),
  antesDaConsulta: (n: number) => escolher(ANTES_DA_CONSULTA, n),
  naoAchei: (n: number) => escolher(NAO_ACHEI, n),
  talvez: (n: number) => escolher(TALVEZ, n),
};

// Conversa do dia a dia (oi, obrigada, você é robô?) respondida sem procurar no manual.
export function conversaSocial(pergunta: string, n: number): string | null {
  const t = ` ${normalizar(pergunta)} `;
  if (/ (voce|vc|tu) (e|eh) (humana|humano|gente|pessoa|real|robo|ia|uma ia|maquina)|(e|eh) (robo|uma ia|humana|humano|pessoa de verdade)|quem (e|eh) voce|com quem (eu )?(to|estou) falando/.test(t))
    return "Eu sou a assistente virtual do NexoGestão, um programa, não uma pessoa. Mas tô aqui pra te ajudar com o sistema, é só perguntar!";
  if (/^ (obrigad[ao]|obg|valeu|vlw|brigad[ao]|muito obrigad[ao]|show|perfeito|otimo|ok|blz|beleza|entendi|top) ?(viu|mesmo|demais)? $/.test(t))
    return escolher(["De nada! Se precisar de mais alguma coisa, é só chamar 😊", "Imagina! Tô por aqui se surgir outra dúvida.", "Por nada! Qualquer coisa, me chama."], n);
  if (/^ (oi|ola|oie|eai|e ai|opa|bom dia|boa tarde|boa noite|hey|alo) ?(tudo bem|td bem|tudo bom)? $/.test(t))
    return escolher(["Oi! Em que posso te ajudar hoje?", "Olá! Me conta, qual é a sua dúvida?", "Oi, tudo bem? Pode perguntar o que precisar."], n);
  return null;
}

// ---------- A tela em que a pessoa está ----------
// A conversa abre por cima de qualquer tela e sabe qual é: "como faço aqui?" responde sobre ela.

const SOBRE_ESTA_TELA = / (aqui|nesta tela|nessa tela|esta tela|essa tela|desta tela|dessa tela|nesta pagina|nessa pagina|essa pagina|esta pagina) /;

export function perguntaSobreEstaTela(pergunta: string): boolean {
  return SOBRE_ESTA_TELA.test(` ${normalizar(pergunta)} `);
}

// O que dá para fazer na tela aberta: perguntas frequentes primeiro, depois as dicas do "?", e por fim o resumo da tela.
export function respostasDaTela(telaAtual: string, respostas: RespostaDaDuvida[], maximo = 4): RespostaDaDuvida[] {
  const peso = (r: RespostaDaDuvida) => (r.id.startsWith("tela-") ? 2 : r.id.startsWith("dica-") ? 1 : 0);
  const vistas = new Set<string>();
  return respostas
    .filter((r) => r.href === telaAtual)
    .map((r, i) => ({ r, i }))
    .sort((a, b) => peso(a.r) - peso(b.r) || a.i - b.i)
    .map(({ r }) => r)
    .filter((r) => (vistas.has(r.pergunta) ? false : (vistas.add(r.pergunta), true)))
    .slice(0, maximo);
}
