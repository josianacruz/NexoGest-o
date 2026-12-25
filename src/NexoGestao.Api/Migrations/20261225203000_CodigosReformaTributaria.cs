using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using NexoGestao.Api.Data;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    // Reforma tributária (IBS/CBS, 2027): CST-IBS/CBS (3 números) e cClassTrib (6 números) no cadastro do produto.
    // Só acrescenta duas colunas vazias (opcionais); produtos atuais não mudam.
    [DbContext(typeof(AppDbContext))]
    [Migration("20261225203000_CodigosReformaTributaria")]
    public partial class CodigosReformaTributaria : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CstIbsCbs", table: "Produtos", type: "character varying(3)", maxLength: 3, nullable: true);
            migrationBuilder.AddColumn<string>(
                name: "CClassTrib", table: "Produtos", type: "character varying(6)", maxLength: 6, nullable: true);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "CstIbsCbs", table: "Produtos");
            migrationBuilder.DropColumn(name: "CClassTrib", table: "Produtos");
        }
    }
}
