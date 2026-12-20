namespace NexoGestao.Api.Domain;

public enum Modulo
{
    Clientes,
    Produtos,
    Vendas,
    Comandas,
    Cobrancas,
    Agenda,
    Servicos,
    Marketing,
    Financeiro,
    Interesses,
    Afiliados,
    // Lista de clientes que não voltam há 30, 60 ou 90 dias, com mensagem pronta no WhatsApp. Ligado por empresa.
    ChamarDeVolta
}

public enum TipoNegocio
{
    Comercio,
    Alimentacao,
    Beleza,
    Saude,
    Servicos
}
