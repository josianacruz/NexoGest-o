using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    /// <inheritdoc />
    public partial class EntradaPorXmlNotaFornecedor : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Ncm", table: "Produtos", type: "character varying(8)", maxLength: 8, nullable: true);

            migrationBuilder.CreateTable(
                name: "NotasFornecedorImportadas",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    Chave = table.Column<string>(type: "character varying(44)", maxLength: 44, nullable: false),
                    Fornecedor = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: true),
                    Numero = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: true),
                    ValorTotal = table.Column<decimal>(type: "numeric", nullable: false),
                    ImportadaEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_NotasFornecedorImportadas", x => x.Id);
                    table.ForeignKey(
                        name: "FK_NotasFornecedorImportadas_Empresas_EmpresaId",
                        column: x => x.EmpresaId, principalTable: "Empresas", principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_NotasFornecedorImportadas_EmpresaId_Chave",
                table: "NotasFornecedorImportadas", columns: new[] { "EmpresaId", "Chave" }, unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(name: "NotasFornecedorImportadas");
            migrationBuilder.DropColumn(name: "Ncm", table: "Produtos");
        }
    }
}
