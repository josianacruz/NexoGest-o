using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using NexoGestao.Api.Data;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    // Pedido mínimo, taxa por bairro, horário de funcionamento e confirmação de idade no pedido pelo site.
    // Tudo vazio por padrão: as lojas que já usam continuam como estavam.
    [DbContext(typeof(AppDbContext))]
    [Migration("20261230050000_RegrasDaEntrega")]
    public partial class RegrasDaEntrega : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(name: "PedidoMinimo", table: "ConfiguracoesPedidoOnline", type: "numeric(18,2)", precision: 18, scale: 2, nullable: true);
            migrationBuilder.AddColumn<string>(name: "TaxasPorBairroJson", table: "ConfiguracoesPedidoOnline", type: "character varying(8000)", maxLength: 8000, nullable: true);
            migrationBuilder.AddColumn<decimal>(name: "TaxaOutrosBairros", table: "ConfiguracoesPedidoOnline", type: "numeric(18,2)", precision: 18, scale: 2, nullable: true);
            migrationBuilder.AddColumn<string>(name: "HorariosJson", table: "ConfiguracoesPedidoOnline", type: "character varying(1000)", maxLength: 1000, nullable: true);
            migrationBuilder.AddColumn<bool>(name: "ConfirmarIdade", table: "ConfiguracoesPedidoOnline", type: "boolean", nullable: false, defaultValue: false);
            migrationBuilder.AddColumn<string>(name: "Bairro", table: "Comandas", type: "character varying(60)", maxLength: 60, nullable: true);
            migrationBuilder.AddColumn<decimal>(name: "TaxaEntrega", table: "Comandas", type: "numeric(18,2)", precision: 18, scale: 2, nullable: false, defaultValue: 0m);
            migrationBuilder.AddColumn<bool>(name: "ConfirmouIdade", table: "Comandas", type: "boolean", nullable: false, defaultValue: false);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "PedidoMinimo", table: "ConfiguracoesPedidoOnline");
            migrationBuilder.DropColumn(name: "TaxasPorBairroJson", table: "ConfiguracoesPedidoOnline");
            migrationBuilder.DropColumn(name: "TaxaOutrosBairros", table: "ConfiguracoesPedidoOnline");
            migrationBuilder.DropColumn(name: "HorariosJson", table: "ConfiguracoesPedidoOnline");
            migrationBuilder.DropColumn(name: "ConfirmarIdade", table: "ConfiguracoesPedidoOnline");
            migrationBuilder.DropColumn(name: "Bairro", table: "Comandas");
            migrationBuilder.DropColumn(name: "TaxaEntrega", table: "Comandas");
            migrationBuilder.DropColumn(name: "ConfirmouIdade", table: "Comandas");
        }
    }
}
