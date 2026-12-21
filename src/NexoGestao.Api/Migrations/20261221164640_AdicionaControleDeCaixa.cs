using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    /// <inheritdoc />
    public partial class AdicionaControleDeCaixa : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "CaixaId",
                table: "Vendas",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "CaixaId",
                table: "Pagamentos",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "ExigirCaixaAberto",
                table: "Empresas",
                type: "boolean",
                nullable: false,
                defaultValue: true); // empresas que já existem: igual às novas, venda só com caixa aberto

            migrationBuilder.CreateTable(
                name: "Caixas",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    AbertoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    AbertoPor = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                    ValorAbertura = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    ObservacaoAbertura = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    FechadoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    FechadoPor = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                    ValorContado = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: true),
                    DinheiroEsperado = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: true),
                    ObservacaoFechamento = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Caixas", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Caixas_Empresas_EmpresaId",
                        column: x => x.EmpresaId,
                        principalTable: "Empresas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "MovimentosCaixa",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    CaixaId = table.Column<int>(type: "integer", nullable: false),
                    Tipo = table.Column<int>(type: "integer", nullable: false),
                    Valor = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    Descricao = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    Usuario = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                    Data = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MovimentosCaixa", x => x.Id);
                    table.ForeignKey(
                        name: "FK_MovimentosCaixa_Caixas_CaixaId",
                        column: x => x.CaixaId,
                        principalTable: "Caixas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Vendas_CaixaId",
                table: "Vendas",
                column: "CaixaId");

            migrationBuilder.CreateIndex(
                name: "IX_Pagamentos_CaixaId",
                table: "Pagamentos",
                column: "CaixaId");

            migrationBuilder.CreateIndex(
                name: "IX_Caixas_EmpresaId_AbertoEm",
                table: "Caixas",
                columns: new[] { "EmpresaId", "AbertoEm" });

            migrationBuilder.CreateIndex(
                name: "IX_Caixas_UmAbertoPorEmpresa",
                table: "Caixas",
                column: "EmpresaId",
                unique: true,
                filter: "\"FechadoEm\" IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_MovimentosCaixa_CaixaId",
                table: "MovimentosCaixa",
                column: "CaixaId");

            migrationBuilder.AddForeignKey(
                name: "FK_Pagamentos_Caixas_CaixaId",
                table: "Pagamentos",
                column: "CaixaId",
                principalTable: "Caixas",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_Vendas_Caixas_CaixaId",
                table: "Vendas",
                column: "CaixaId",
                principalTable: "Caixas",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Pagamentos_Caixas_CaixaId",
                table: "Pagamentos");

            migrationBuilder.DropForeignKey(
                name: "FK_Vendas_Caixas_CaixaId",
                table: "Vendas");

            migrationBuilder.DropTable(
                name: "MovimentosCaixa");

            migrationBuilder.DropTable(
                name: "Caixas");

            migrationBuilder.DropIndex(
                name: "IX_Vendas_CaixaId",
                table: "Vendas");

            migrationBuilder.DropIndex(
                name: "IX_Pagamentos_CaixaId",
                table: "Pagamentos");

            migrationBuilder.DropColumn(
                name: "CaixaId",
                table: "Vendas");

            migrationBuilder.DropColumn(
                name: "CaixaId",
                table: "Pagamentos");

            migrationBuilder.DropColumn(
                name: "ExigirCaixaAberto",
                table: "Empresas");
        }
    }
}
