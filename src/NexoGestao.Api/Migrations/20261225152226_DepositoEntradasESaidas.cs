using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    /// <inheritdoc />
    public partial class DepositoEntradasESaidas : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ChaveEnvio",
                table: "MovimentacoesEstoque",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Destino",
                table: "MovimentacoesEstoque",
                type: "character varying(120)",
                maxLength: 120,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Fornecedor",
                table: "MovimentacoesEstoque",
                type: "character varying(120)",
                maxLength: 120,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "MotivoTipo",
                table: "MovimentacoesEstoque",
                type: "character varying(20)",
                maxLength: 20,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "NotaFiscal",
                table: "MovimentacoesEstoque",
                type: "character varying(60)",
                maxLength: 60,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_MovimentacoesEstoque_EmpresaId_ChaveEnvio",
                table: "MovimentacoesEstoque",
                columns: new[] { "EmpresaId", "ChaveEnvio" },
                unique: true,
                filter: "\"ChaveEnvio\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_MovimentacoesEstoque_EmpresaId_Tipo_Data",
                table: "MovimentacoesEstoque",
                columns: new[] { "EmpresaId", "Tipo", "Data" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_MovimentacoesEstoque_EmpresaId_ChaveEnvio",
                table: "MovimentacoesEstoque");

            migrationBuilder.DropIndex(
                name: "IX_MovimentacoesEstoque_EmpresaId_Tipo_Data",
                table: "MovimentacoesEstoque");

            migrationBuilder.DropColumn(
                name: "ChaveEnvio",
                table: "MovimentacoesEstoque");

            migrationBuilder.DropColumn(
                name: "Destino",
                table: "MovimentacoesEstoque");

            migrationBuilder.DropColumn(
                name: "Fornecedor",
                table: "MovimentacoesEstoque");

            migrationBuilder.DropColumn(
                name: "MotivoTipo",
                table: "MovimentacoesEstoque");

            migrationBuilder.DropColumn(
                name: "NotaFiscal",
                table: "MovimentacoesEstoque");
        }
    }
}
