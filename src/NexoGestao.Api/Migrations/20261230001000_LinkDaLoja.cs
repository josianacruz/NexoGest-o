using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using NexoGestao.Api.Data;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    // Link do cardápio com o nome da loja (site/deposito-mg). Coluna vazia; a API preenche pelo nome da loja
    // na primeira vez que a dona abre "Pedidos pelo site". Único entre as lojas (vários vazios podem).
    [DbContext(typeof(AppDbContext))]
    [Migration("20261230001000_LinkDaLoja")]
    public partial class LinkDaLoja : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "LinkDaLoja", table: "ConfiguracoesPedidoOnline", type: "character varying(40)", maxLength: 40, nullable: true);
            migrationBuilder.CreateIndex(
                name: "IX_ConfiguracoesPedidoOnline_LinkDaLoja", table: "ConfiguracoesPedidoOnline", column: "LinkDaLoja", unique: true);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(name: "IX_ConfiguracoesPedidoOnline_LinkDaLoja", table: "ConfiguracoesPedidoOnline");
            migrationBuilder.DropColumn(name: "LinkDaLoja", table: "ConfiguracoesPedidoOnline");
        }
    }
}
