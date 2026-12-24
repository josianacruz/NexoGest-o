namespace NexoGestao.Api.Domain;

// Regras de transição do Pedido, validadas no servidor. Produção, destino e pagamento andam
// separados: mexer num nunca muda o outro (pagamento só muda a partir da venda, no fechamento).
// A Etapa antiga da comanda continua sendo atualizada como espelho, para as telas atuais
// (Comandas, Entregas, acompanhamento do cliente) seguirem funcionando sem alteração.
public static class PedidoFluxo
{
    public static Pedido CriarAPartirDaComanda(
        Comanda comanda, IEnumerable<(int? ProdutoId, string Nome, int Quantidade, decimal PrecoUnitario)> itens,
        string? usuarioId = null)
    {
        var pedido = new Pedido
        {
            EmpresaId = comanda.EmpresaId,
            Comanda = comanda,
            Numero = comanda.Numero,
            Origem = comanda.Origem,
            Modalidade = comanda.Modo ?? ModoPedido.NoLocal,
            NomeCliente = comanda.NomeCliente,
            Celular = comanda.Celular,
            Mesa = comanda.Mesa,
            Endereco = comanda.Endereco,
            Observacao = comanda.Observacao,
            CriadoEm = comanda.DataAbertura,
            AtualizadoEm = DateTime.UtcNow,
        };
        foreach (var i in itens)
            pedido.Itens.Add(new ItemPedido
            {
                EmpresaId = comanda.EmpresaId,
                ProdutoId = i.ProdutoId,
                Nome = i.Nome,
                Quantidade = i.Quantidade,
                PrecoUnitario = i.PrecoUnitario,
            });
        AplicarEtapaAntiga(pedido, comanda.Etapa);
        pedido.Historico.Add(new HistoricoPedido
        {
            EmpresaId = comanda.EmpresaId,
            Campo = "Criacao",
            Para = $"{pedido.Origem}/{pedido.Modalidade}",
            UsuarioId = usuarioId,
        });
        return pedido;
    }

    // Pedidos antigos (antes desta etapa) nascem do estado em que a comanda já estava.
    public static void AplicarEtapaAntiga(Pedido pedido, EtapaPedido etapa)
    {
        pedido.Producao = etapa switch
        {
            EtapaPedido.Recebido => StatusProducao.Recebido,
            EtapaPedido.Preparando => StatusProducao.Preparando,
            _ => StatusProducao.Pronto,
        };
        pedido.Destino = etapa switch
        {
            EtapaPedido.Recebido or EtapaPedido.Preparando => StatusDestino.AguardandoExpedicao,
            EtapaPedido.AguardandoMotoboy => StatusDestino.AguardandoEntregador,
            EtapaPedido.Pronto => pedido.Modalidade switch
            {
                ModoPedido.Entrega => StatusDestino.SaiuParaEntrega,
                ModoPedido.Retirar => StatusDestino.AguardandoRetirada,
                _ => StatusDestino.AguardandoServicoMesa,
            },
            EtapaPedido.Entregue => pedido.Modalidade switch
            {
                ModoPedido.Entrega => StatusDestino.Entregue,
                ModoPedido.Retirar => StatusDestino.Retirado,
                _ => StatusDestino.Servido,
            },
            _ => pedido.Destino,
        };
    }

    public static EtapaPedido EtapaAntigaEquivalente(Pedido pedido) => pedido.Destino switch
    {
        StatusDestino.AguardandoEntregador => EtapaPedido.AguardandoMotoboy,
        StatusDestino.Coletado or StatusDestino.SaiuParaEntrega
            or StatusDestino.AguardandoRetirada or StatusDestino.AguardandoServicoMesa => EtapaPedido.Pronto,
        StatusDestino.Entregue or StatusDestino.Retirado or StatusDestino.Servido => EtapaPedido.Entregue,
        _ => pedido.Producao switch
        {
            StatusProducao.Preparando => EtapaPedido.Preparando,
            StatusProducao.Pronto => EtapaPedido.Pronto,
            _ => EtapaPedido.Recebido,
        },
    };

    // Devolve a mensagem de erro, ou null se a transição foi feita (com histórico registrado).
    public static string? TransicionarProducao(Pedido pedido, StatusProducao nova, string? usuarioId = null)
    {
        if (nova == pedido.Producao)
            return null;
        var valida = (pedido.Producao, nova) switch
        {
            (StatusProducao.Recebido, StatusProducao.Preparando) => true,
            (StatusProducao.Preparando, StatusProducao.Pronto) => true,
            (StatusProducao.Preparando, StatusProducao.Recebido) => true, // correção da cozinha
            (StatusProducao.Pronto, StatusProducao.Preparando) =>
                pedido.Destino is StatusDestino.AguardandoExpedicao or StatusDestino.AguardandoEntregador
                    or StatusDestino.AguardandoRetirada or StatusDestino.AguardandoServicoMesa,
            _ => false,
        };
        if (!valida)
            return $"Não dá para ir de {pedido.Producao} para {nova} na produção.";
        Registrar(pedido, "Producao", pedido.Producao.ToString(), nova.ToString(), usuarioId);
        pedido.Producao = nova;
        pedido.AtualizadoEm = DateTime.UtcNow;
        return null;
    }

    public static string? TransicionarDestino(Pedido pedido, StatusDestino novo, string? usuarioId = null)
    {
        if (novo == pedido.Destino)
            return null;
        var aguardandoCerto = pedido.Modalidade switch
        {
            ModoPedido.Entrega => StatusDestino.AguardandoEntregador,
            ModoPedido.Retirar => StatusDestino.AguardandoRetirada,
            _ => StatusDestino.AguardandoServicoMesa,
        };
        var valida = (pedido.Destino, novo) switch
        {
            (StatusDestino.AguardandoExpedicao, var d) when d == aguardandoCerto =>
                pedido.Producao == StatusProducao.Pronto,
            (StatusDestino.AguardandoServicoMesa, StatusDestino.Servido) => true,
            (StatusDestino.AguardandoRetirada, StatusDestino.Retirado) => true,
            (StatusDestino.AguardandoEntregador, StatusDestino.Coletado) => true,
            (StatusDestino.Coletado, StatusDestino.SaiuParaEntrega) => true,
            (StatusDestino.SaiuParaEntrega, StatusDestino.Entregue) => true,
            // Correções de um passo para trás, nunca a partir de um estado final.
            (StatusDestino.AguardandoServicoMesa or StatusDestino.AguardandoRetirada
                or StatusDestino.AguardandoEntregador, StatusDestino.AguardandoExpedicao) => true,
            (StatusDestino.Coletado, StatusDestino.AguardandoEntregador) => true,
            _ => false,
        };
        if (!valida)
            return pedido.Destino == StatusDestino.AguardandoExpedicao && pedido.Producao != StatusProducao.Pronto
                ? "O pedido ainda não está pronto na cozinha."
                : $"Não dá para ir de {pedido.Destino} para {novo} no destino deste pedido.";
        Registrar(pedido, "Destino", pedido.Destino.ToString(), novo.ToString(), usuarioId);
        pedido.Destino = novo;
        pedido.AtualizadoEm = DateTime.UtcNow;
        return null;
    }

    // Telas atuais mudam a Etapa da comanda: o Pedido acompanha, com histórico do que mudou.
    public static void SincronizarComEtapaAntiga(Pedido pedido, EtapaPedido etapa, string? usuarioId = null)
    {
        var producaoAntes = pedido.Producao;
        var destinoAntes = pedido.Destino;
        AplicarEtapaAntiga(pedido, etapa);
        if (pedido.Producao != producaoAntes)
            Registrar(pedido, "Producao", producaoAntes.ToString(), pedido.Producao.ToString(), usuarioId);
        if (pedido.Destino != destinoAntes)
            Registrar(pedido, "Destino", destinoAntes.ToString(), pedido.Destino.ToString(), usuarioId);
        pedido.AtualizadoEm = DateTime.UtcNow;
    }

    // Pagamento não é transição manual: vem da venda do fechamento (ou da falta dela).
    public static void SincronizarPagamento(Pedido pedido, Venda? venda, string? usuarioId = null)
    {
        var novo = venda switch
        {
            null => StatusPagamentoPedido.Pendente,
            { Cancelada: true } => StatusPagamentoPedido.Estornado,
            { SaldoDevedor: > 0, ValorRecebido: > 0 } => StatusPagamentoPedido.Parcial,
            { SaldoDevedor: > 0 } => StatusPagamentoPedido.Pendente,
            _ => StatusPagamentoPedido.Pago,
        };
        if (novo == pedido.Pagamento)
            return;
        Registrar(pedido, "Pagamento", pedido.Pagamento.ToString(), novo.ToString(), usuarioId);
        pedido.Pagamento = novo;
        pedido.AtualizadoEm = DateTime.UtcNow;
    }

    private static void Registrar(Pedido pedido, string campo, string de, string para, string? usuarioId) =>
        pedido.Historico.Add(new HistoricoPedido
        {
            EmpresaId = pedido.EmpresaId,
            Campo = campo,
            De = de,
            Para = para,
            UsuarioId = usuarioId,
        });
}
