using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using NexoGestao.Api.Data;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    // Último ponto do motoboy enquanto o pedido está a caminho (só quando ele aceita mostrar). Sem histórico:
    // a API apaga quando entrega ou quando o pedido volta.
    [DbContext(typeof(AppDbContext))]
    [Migration("20261230040000_LocalizacaoDoMotoboy")]
    public partial class LocalizacaoDoMotoboy : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<double>(name: "LatitudeMotoboy", table: "Comandas", type: "double precision", nullable: true);
            migrationBuilder.AddColumn<double>(name: "LongitudeMotoboy", table: "Comandas", type: "double precision", nullable: true);
            migrationBuilder.AddColumn<DateTime>(name: "LocalizacaoEm", table: "Comandas", type: "timestamp with time zone", nullable: true);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "LatitudeMotoboy", table: "Comandas");
            migrationBuilder.DropColumn(name: "LongitudeMotoboy", table: "Comandas");
            migrationBuilder.DropColumn(name: "LocalizacaoEm", table: "Comandas");
        }
    }
}
