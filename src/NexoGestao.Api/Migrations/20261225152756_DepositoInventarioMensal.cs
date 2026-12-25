using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    /// <inheritdoc />
    public partial class DepositoInventarioMensal : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Inventarios",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    Referencia = table.Column<string>(type: "character varying(7)", maxLength: 7, nullable: false),
                    DataCorte = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    Status = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    AbertoPor = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    AbertoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    ContagemEnviadaPor = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    ContagemEnviadaEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    EnviadoParaAprovacaoPor = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    EnviadoParaAprovacaoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    AprovadoPor = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    AprovadoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    CanceladoPor = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    CanceladoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Inventarios", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Inventarios_Empresas_EmpresaId",
                        column: x => x.EmpresaId,
                        principalTable: "Empresas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "ItensInventario",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    InventarioId = table.Column<int>(type: "integer", nullable: false),
                    ProdutoId = table.Column<int>(type: "integer", nullable: false),
                    NomeProduto = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    Unidade = table.Column<string>(type: "character varying(2)", maxLength: 2, nullable: false),
                    ConteudoEmbalagem = table.Column<int>(type: "integer", nullable: false),
                    SaldoSistema = table.Column<decimal>(type: "numeric", nullable: false),
                    CustoUnitario = table.Column<decimal>(type: "numeric", nullable: false),
                    Contagem = table.Column<decimal>(type: "numeric", nullable: true),
                    ContadoPor = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    ContadoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    Justificativa = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    AjusteAplicado = table.Column<decimal>(type: "numeric", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ItensInventario", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ItensInventario_Inventarios_InventarioId",
                        column: x => x.InventarioId,
                        principalTable: "Inventarios",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_ItensInventario_Produtos_ProdutoId",
                        column: x => x.ProdutoId,
                        principalTable: "Produtos",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Inventarios_EmpresaId_AbertoEm",
                table: "Inventarios",
                columns: new[] { "EmpresaId", "AbertoEm" });

            migrationBuilder.CreateIndex(
                name: "IX_Inventarios_UmAbertoPorLoja",
                table: "Inventarios",
                column: "EmpresaId",
                unique: true,
                filter: "\"Status\" IN ('Contagem','Conferencia','AguardandoAprovacao')");

            migrationBuilder.CreateIndex(
                name: "IX_ItensInventario_InventarioId_ProdutoId",
                table: "ItensInventario",
                columns: new[] { "InventarioId", "ProdutoId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ItensInventario_ProdutoId",
                table: "ItensInventario",
                column: "ProdutoId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ItensInventario");

            migrationBuilder.DropTable(
                name: "Inventarios");
        }
    }
}
