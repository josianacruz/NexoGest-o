using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    /// <inheritdoc />
    public partial class AdicionaPedidoPeloSite : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Celular",
                table: "Comandas",
                type: "character varying(20)",
                maxLength: 20,
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "ClienteAvisouPix",
                table: "Comandas",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "CodigoPublico",
                table: "Comandas",
                type: "character varying(40)",
                maxLength: 40,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Endereco",
                table: "Comandas",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Mesa",
                table: "Comandas",
                type: "character varying(10)",
                maxLength: 10,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Modo",
                table: "Comandas",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Observacao",
                table: "Comandas",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Origem",
                table: "Comandas",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<bool>(
                name: "PagarPorPix",
                table: "Comandas",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateTable(
                name: "ConfiguracoesPedidoOnline",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    Ativo = table.Column<bool>(type: "boolean", nullable: false),
                    AceitaNoLocal = table.Column<bool>(type: "boolean", nullable: false),
                    AceitaRetirar = table.Column<bool>(type: "boolean", nullable: false),
                    AceitaEntrega = table.Column<bool>(type: "boolean", nullable: false),
                    Aviso = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    TipoChavePix = table.Column<int>(type: "integer", nullable: true),
                    ChavePix = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: true),
                    NomeRecebedor = table.Column<string>(type: "character varying(25)", maxLength: 25, nullable: true),
                    CidadeRecebedor = table.Column<string>(type: "character varying(15)", maxLength: 15, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ConfiguracoesPedidoOnline", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ConfiguracoesPedidoOnline_Empresas_EmpresaId",
                        column: x => x.EmpresaId,
                        principalTable: "Empresas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Comandas_CodigoPublico",
                table: "Comandas",
                column: "CodigoPublico",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ConfiguracoesPedidoOnline_EmpresaId",
                table: "ConfiguracoesPedidoOnline",
                column: "EmpresaId",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ConfiguracoesPedidoOnline");

            migrationBuilder.DropIndex(
                name: "IX_Comandas_CodigoPublico",
                table: "Comandas");

            migrationBuilder.DropColumn(
                name: "Celular",
                table: "Comandas");

            migrationBuilder.DropColumn(
                name: "ClienteAvisouPix",
                table: "Comandas");

            migrationBuilder.DropColumn(
                name: "CodigoPublico",
                table: "Comandas");

            migrationBuilder.DropColumn(
                name: "Endereco",
                table: "Comandas");

            migrationBuilder.DropColumn(
                name: "Mesa",
                table: "Comandas");

            migrationBuilder.DropColumn(
                name: "Modo",
                table: "Comandas");

            migrationBuilder.DropColumn(
                name: "Observacao",
                table: "Comandas");

            migrationBuilder.DropColumn(
                name: "Origem",
                table: "Comandas");

            migrationBuilder.DropColumn(
                name: "PagarPorPix",
                table: "Comandas");
        }
    }
}
