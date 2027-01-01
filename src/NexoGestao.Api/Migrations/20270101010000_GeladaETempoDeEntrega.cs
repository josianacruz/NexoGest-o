using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using NexoGestao.Api.Data;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    // Depósito: o cliente escolhe a bebida gelada ou natural (por item) e vê a previsão da entrega ("30 a 45 min").
    // Tudo vazio por padrão: as lojas que já usam continuam como estavam.
    [DbContext(typeof(AppDbContext))]
    [Migration("20270101010000_GeladaETempoDeEntrega")]
    public partial class GeladaETempoDeEntrega : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(name: "Gelada", table: "ItensComanda", type: "boolean", nullable: true);
            migrationBuilder.AddColumn<int>(name: "TempoEntregaMin", table: "ConfiguracoesPedidoOnline", type: "integer", nullable: true);
            migrationBuilder.AddColumn<int>(name: "TempoEntregaMax", table: "ConfiguracoesPedidoOnline", type: "integer", nullable: true);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "Gelada", table: "ItensComanda");
            migrationBuilder.DropColumn(name: "TempoEntregaMin", table: "ConfiguracoesPedidoOnline");
            migrationBuilder.DropColumn(name: "TempoEntregaMax", table: "ConfiguracoesPedidoOnline");
        }
    }
}
