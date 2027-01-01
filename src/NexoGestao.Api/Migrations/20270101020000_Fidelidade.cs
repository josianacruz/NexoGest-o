using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using NexoGestao.Api.Data;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    // Fidelidade do pedido pelo site: a cada N pedidos do mesmo celular, o próximo ganha um desconto.
    // Desligada por padrão: as lojas que já usam continuam como estavam.
    [DbContext(typeof(AppDbContext))]
    [Migration("20270101020000_Fidelidade")]
    public partial class Fidelidade : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(name: "DescontoFidelidade", table: "Comandas", type: "numeric(18,2)", precision: 18, scale: 2, nullable: false, defaultValue: 0m);
            migrationBuilder.AddColumn<bool>(name: "FidelidadeAtiva", table: "ConfiguracoesPedidoOnline", type: "boolean", nullable: false, defaultValue: false);
            migrationBuilder.AddColumn<int>(name: "FidelidadePedidos", table: "ConfiguracoesPedidoOnline", type: "integer", nullable: false, defaultValue: 10);
            migrationBuilder.AddColumn<decimal>(name: "FidelidadeDesconto", table: "ConfiguracoesPedidoOnline", type: "numeric(18,2)", precision: 18, scale: 2, nullable: false, defaultValue: 0m);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "DescontoFidelidade", table: "Comandas");
            migrationBuilder.DropColumn(name: "FidelidadeAtiva", table: "ConfiguracoesPedidoOnline");
            migrationBuilder.DropColumn(name: "FidelidadePedidos", table: "ConfiguracoesPedidoOnline");
            migrationBuilder.DropColumn(name: "FidelidadeDesconto", table: "ConfiguracoesPedidoOnline");
        }
    }
}
