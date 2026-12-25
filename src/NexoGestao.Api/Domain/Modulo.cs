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
    ChamarDeVolta,
    // Depósito: estoque atual, entradas, saídas e o balanço do mês. Ligado por empresa (a loja escolhe).
    // Com ele ligado, o PDV só vende sem estoque com o ok da dona ou da gerente.
    Deposito
}

public enum TipoNegocio
{
    Comercio,
    Alimentacao,
    Beleza,
    Saude,
    Servicos
}
