using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using NexoGestao.Api.Data;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    // Cor do cardápio escolhida pela dona ("#RRGGBB"). Sem cor, o cardápio sugere pela foto do produto.
    [DbContext(typeof(AppDbContext))]
    [Migration("20261224183000_CorDoCardapio")]
    public partial class CorDoCardapio : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CorCardapio",
                table: "ConfiguracoesPedidoOnline",
                type: "character varying(7)",
                maxLength: 7,
                nullable: true);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CorCardapio",
                table: "ConfiguracoesPedidoOnline");
        }
    }
}
