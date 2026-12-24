// Ajuda de cada tela (botão "?"): balões curtos que apontam para os botões e campos da tela aberta.
// Cada dica aponta para um elemento marcado com data-ajuda="<alvo>" na tela. Na hora de mostrar, só entram as dicas
// cujo elemento está na tela (o que é de outro tipo de negócio ou está escondido não aparece).
// As dicas de uma janela (formulário que abre por cima) ficam na mesma lista: o "?" da janela mostra só as de dentro dela.

export interface DicaDeAjuda {
  alvo: string; // valor de data-ajuda no elemento
  titulo: string;
  texto: string;
}

export const AJUDA_DAS_TELAS: Record<string, DicaDeAjuda[]> = {
  "/inicio": [
    { alvo: "inicio-agendar", titulo: "Agendar agora", texto: "Marca um horário em poucos toques: escolha quem vem, o serviço e confirme." },
    { alvo: "inicio-novidade", titulo: "Enviar novidade", texto: "Publique uma novidade ou promoção. Ela aparece por 24 horas na sua página de agendamento." },
    { alvo: "inicio-venda", titulo: "Nova venda", texto: "Leva direto para registrar uma venda." },
    { alvo: "inicio-mandar", titulo: "Mandar para a cliente", texto: "Copie ou mande pelo WhatsApp o link para agendar e a tabela de serviços com os preços." },
  ],
  "/agenda": [
    { alvo: "agenda-novo", titulo: "Novo agendamento", texto: "Escolha o cliente, o serviço, o dia e a hora, e salve." },
    { alvo: "agenda-config", titulo: "Configurações da agenda", texto: "Aqui fica o link para os clientes marcarem sozinhos e os lembretes de confirmação." },
    { alvo: "agenda-link", titulo: "Link de agendamento", texto: "Mande este link para os clientes. Eles marcam sozinhos, sem senha, nos serviços liberados para o link." },
  ],
  "/servicos": [
    { alvo: "servico-novo", titulo: "Novo serviço", texto: "Cadastre o nome, o preço e quanto tempo o serviço leva." },
    { alvo: "servico-online", titulo: "Agendar pelo link", texto: "Deixe marcado para este serviço aparecer no seu link de agendamento." },
    { alvo: "servico-foto", titulo: "Foto antes", texto: "Marque se a cliente precisa mandar foto antes. Você vê a foto em Avaliações e responde o preço." },
  ],
  "/clientes": [
    { alvo: "cliente-novo", titulo: "Novo cliente", texto: "Só o nome é obrigatório. Com o telefone, dá para chamar no WhatsApp com um toque." },
    { alvo: "cliente-busca", titulo: "Buscar", texto: "Digite parte do nome, do telefone ou do e-mail para achar rápido." },
  ],
  "/vendas": [
    { alvo: "venda-nova", titulo: "Nova venda", texto: "Abre o formulário para registrar uma venda." },
    { alvo: "venda-codigo", titulo: "Produto", texto: "Procure pelo nome ou código e toque no produto, confira a quantidade e toque em + Adicionar. Pela 📷, o produto já entra no carrinho. Código novo abre o cadastro." },
    { alvo: "venda-pagamento", titulo: "Forma de pagamento", texto: "Dinheiro, Pix, cartão ou fiado. No fiado, o valor fica em Cobranças até você receber." },
    { alvo: "venda-finalizar", titulo: "Finalizar venda", texto: "Confira o total e toque aqui para salvar a venda." },
    { alvo: "venda-historico", titulo: "Histórico", texto: "Todas as vendas já feitas ficam aqui embaixo." },
  ],
  "/comandas": [
    { alvo: "comanda-abrir", titulo: "Abrir comanda", texto: "Abre uma comanda nova para uma mesa ou cliente. O nome é opcional." },
    { alvo: "comanda-codigo", titulo: "Produto", texto: "Com a comanda aberta, bipe com a câmera ou procure pelo nome ou código (digite / para ver todos). Toque no produto, confira a quantidade e toque em + Adicionar." },
    { alvo: "comanda-dividir", titulo: "Dividir a conta", texto: "Divide o total por pessoas ou deixa cada um puxar os itens que pediu. Mostra quanto cada um paga." },
    { alvo: "comanda-filtro", titulo: "Filtrar comandas", texto: "Veja só entregas, retirada, mesa ou Pix pendente. A cor da borda mostra a situação: vermelho é entrega atrasada, roxo é entregue faltando fechar." },
    { alvo: "comanda-fechar", titulo: "Fechar comanda", texto: "Quando o cliente for pagar, escolha a forma de pagamento e toque aqui. Entregou, fechou: não deixe comanda entregue aberta." },
  ],
  "/produtos": [
    { alvo: "produto-ler-codigo", titulo: "Ler código", texto: "Leia o código com a câmera: produto novo abre o cadastro, o que já existe abre para editar." },
    { alvo: "produto-novo", titulo: "Novo produto", texto: "Cadastre nome, preço, foto e quanto tem em estoque." },
  ],
  "/caixa": [
    { alvo: "caixa-abrir", titulo: "Abrir caixa", texto: "Comece o dia aqui: toque e diga quanto tem de troco na gaveta." },
    { alvo: "caixa-entrada", titulo: "Pus dinheiro no caixa", texto: "Para dinheiro que entra sem ser venda, como mais troco." },
    { alvo: "caixa-retirada", titulo: "Tirei dinheiro do caixa", texto: "Para dinheiro que sai da gaveta, como pagar um fornecedor ou levar ao banco." },
    { alvo: "caixa-fechar", titulo: "Fechar caixa", texto: "No fim do dia, toque aqui e conte o dinheiro da gaveta." },
    { alvo: "caixa-historico", titulo: "Histórico", texto: "Os caixas já fechados ficam guardados aqui." },
    { alvo: "caixa-regra", titulo: "Só vender com o caixa aberto", texto: "Ligado, as telas onde você recebe pedem para abrir o caixa antes." },
    { alvo: "caixa-troco", titulo: "Dinheiro para troco", texto: "Quanto de dinheiro já tem na gaveta agora, antes da primeira venda." },
    { alvo: "caixa-contado", titulo: "Dinheiro contado", texto: "Conte as notas e moedas da gaveta e digite o total." },
    { alvo: "caixa-diferenca", titulo: "Sobrou ou faltou", texto: "O sistema compara o que você contou com o que devia ter na gaveta." },
  ],
  "/caixa/historico": [{ alvo: "historico-lista", titulo: "Caixas fechados", texto: "Toque em um caixa para ver o que entrou, o que saiu e a conta do dinheiro." }],
  "/cobrancas": [
    { alvo: "cobranca-vencidas", titulo: "Vencidas", texto: "Quanto já passou do dia de pagar e ainda não entrou." },
    { alvo: "cobranca-whatsapp", titulo: "Cobrar no WhatsApp", texto: "Abre o WhatsApp com a mensagem de cobrança pronta." },
    { alvo: "cobranca-pagar", titulo: "Registrar pagamento", texto: "Quando receber, toque aqui e diga quanto e como foi pago." },
  ],
  "/contas": [
    { alvo: "conta-nova", titulo: "Nova conta", texto: "Para quem chegou sem horário marcado." },
    { alvo: "conta-fechar", titulo: "Fechar conta", texto: "Toque quando a cliente for pagar e escolha como ela pagou. O valor vai para os Relatórios." },
  ],
  "/cardapio": [{ alvo: "cardapio-comidas", titulo: "Cardápio do salão", texto: "Monte o café, a água e os lanchinhos que você oferece. Eles entram na conta da cliente." }],
  "/tabela-de-servicos": [{ alvo: "tabela-enviar", titulo: "Enviar pelo WhatsApp", texto: "Manda a tabela e o link para agendar numa mensagem só. Você escolhe a cliente no WhatsApp." }],
  "/avaliacoes": [
    { alvo: "avaliacao-responder", titulo: "Responder", texto: "Veja as fotos da cliente e diga o valor." },
    { alvo: "avaliacao-enviar", titulo: "Enviar o valor", texto: "Salva o valor e abre o WhatsApp com a mensagem pronta para a cliente." },
  ],
  "/marketing": [
    { alvo: "mkt-promocao", titulo: "Criar promoção", texto: "Monte uma arte de promoção com preço, foto e frase de destaque." },
    { alvo: "mkt-cardapio", titulo: "Criar cardápio", texto: "Monte a arte do seu cardápio para divulgar." },
    { alvo: "mkt-aniversariantes", titulo: "Aniversariantes", texto: "Quem faz aniversário no mês, com a mensagem pronta no WhatsApp." },
  ],
  "/relatorios": [
    { alvo: "rel-periodo", titulo: "Período", texto: "Escolha hoje, esta semana, este mês ou um período do seu jeito." },
    { alvo: "rel-total", titulo: "Resumo", texto: "Quanto vendeu, quanto já recebeu e quanto falta receber no período." },
  ],
  "/configuracoes": [
    { alvo: "cfg-nome", titulo: "Nome da loja", texto: "É o nome que aparece no sistema e nas páginas dos seus clientes." },
    { alvo: "cfg-whatsapp", titulo: "WhatsApp da loja", texto: "Com o WhatsApp salvo, o botão para falar com você aparece nas páginas da loja." },
    { alvo: "cfg-aparencia", titulo: "Aparência", texto: "Escolha o modo claro ou o escuro. Vale para este aparelho." },
  ],
  "/interesses": [{ alvo: "interesse-reservar", titulo: "Reservar", texto: "Separa o produto para quem pediu. Depois marque se vendeu ou se não avançou." }],
};

export function dicasDaTela(caminho: string): DicaDeAjuda[] {
  return AJUDA_DAS_TELAS[caminho] ?? [];
}

// Só as dicas cujo elemento está na tela, na ordem da lista.
export function dicasPresentes(caminho: string, temNaTela: (alvo: string) => boolean): DicaDeAjuda[] {
  return dicasDaTela(caminho).filter((d) => temNaTela(d.alvo));
}

// Onde o balão fica: embaixo do elemento quando cabe, senão em cima. A seta aponta para o meio do elemento.
export function posicaoDoBalao(
  alvo: { top: number; bottom: number; left: number; width: number },
  tela: { largura: number; altura: number },
  balao: { largura: number; altura: number },
  margem = 12
): { embaixo: boolean; top: number; left: number; seta: number } {
  const espacoEmbaixo = tela.altura - alvo.bottom;
  const embaixo = espacoEmbaixo >= balao.altura + margem * 2 || espacoEmbaixo >= alvo.top;
  const top = embaixo ? alvo.bottom + margem : Math.max(margem, alvo.top - margem - balao.altura);
  const meio = alvo.left + alvo.width / 2;
  const left = Math.min(Math.max(margem, meio - balao.largura / 2), Math.max(margem, tela.largura - balao.largura - margem));
  const seta = Math.min(Math.max(20, meio - left), balao.largura - 20);
  return { embaixo, top, left, seta };
}
