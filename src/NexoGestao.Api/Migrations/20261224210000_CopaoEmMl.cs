using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using NexoGestao.Api.Data;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    // Copão/dose do depósito: conteúdo da garrafa em ml, ml da garrafa aberta e dose em ml na ficha do combo.
    // Só acrescenta colunas com padrão 0; produtos e combos atuais não mudam.
    [DbContext(typeof(AppDbContext))]
    [Migration("20261224210000_CopaoEmMl")]
    public partial class CopaoEmMl : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "ConteudoMl", table: "Produtos", type: "integer", nullable: false, defaultValue: 0);
            migrationBuilder.AddColumn<decimal>(
                name: "EstoqueMl", table: "Produtos", type: "numeric", nullable: false, defaultValue: 0m);
            migrationBuilder.AddColumn<int>(
                name: "Ml", table: "ItensCombo", type: "integer", nullable: false, defaultValue: 0);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "ConteudoMl", table: "Produtos");
            migrationBuilder.DropColumn(name: "EstoqueMl", table: "Produtos");
            migrationBuilder.DropColumn(name: "Ml", table: "ItensCombo");
        }
    }
}
