using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    /// <inheritdoc />
    public partial class PixDaLojaEmTodosOsPagamentos : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ConfiguracoesPix",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    TipoChavePix = table.Column<int>(type: "integer", nullable: false),
                    ChavePix = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    NomeRecebedor = table.Column<string>(type: "character varying(25)", maxLength: 25, nullable: false),
                    CidadeRecebedor = table.Column<string>(type: "character varying(15)", maxLength: 15, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ConfiguracoesPix", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ConfiguracoesPix_Empresas_EmpresaId",
                        column: x => x.EmpresaId,
                        principalTable: "Empresas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ConfiguracoesPix_EmpresaId",
                table: "ConfiguracoesPix",
                column: "EmpresaId",
                unique: true);

            // A chave que a dona já tinha cadastrado em "Pedidos pelo site" passa a ser o Pix da loja inteira.
            migrationBuilder.Sql(@"
                INSERT INTO ""ConfiguracoesPix"" (""EmpresaId"", ""TipoChavePix"", ""ChavePix"", ""NomeRecebedor"", ""CidadeRecebedor"")
                SELECT ""EmpresaId"", ""TipoChavePix"", ""ChavePix"", ""NomeRecebedor"", ""CidadeRecebedor""
                FROM ""ConfiguracoesPedidoOnline""
                WHERE ""TipoChavePix"" IS NOT NULL AND COALESCE(""ChavePix"", '') <> ''
                  AND COALESCE(""NomeRecebedor"", '') <> '' AND COALESCE(""CidadeRecebedor"", '') <> '';");

            migrationBuilder.DropColumn(
                name: "ChavePix",
                table: "ConfiguracoesPedidoOnline");

            migrationBuilder.DropColumn(
                name: "CidadeRecebedor",
                table: "ConfiguracoesPedidoOnline");

            migrationBuilder.DropColumn(
                name: "NomeRecebedor",
                table: "ConfiguracoesPedidoOnline");

            migrationBuilder.DropColumn(
                name: "TipoChavePix",
                table: "ConfiguracoesPedidoOnline");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ChavePix",
                table: "ConfiguracoesPedidoOnline",
                type: "character varying(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CidadeRecebedor",
                table: "ConfiguracoesPedidoOnline",
                type: "character varying(15)",
                maxLength: 15,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "NomeRecebedor",
                table: "ConfiguracoesPedidoOnline",
                type: "character varying(25)",
                maxLength: 25,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "TipoChavePix",
                table: "ConfiguracoesPedidoOnline",
                type: "integer",
                nullable: true);

            migrationBuilder.Sql(@"
                UPDATE ""ConfiguracoesPedidoOnline"" p
                SET ""TipoChavePix"" = x.""TipoChavePix"", ""ChavePix"" = x.""ChavePix"", ""NomeRecebedor"" = x.""NomeRecebedor"", ""CidadeRecebedor"" = x.""CidadeRecebedor""
                FROM ""ConfiguracoesPix"" x WHERE x.""EmpresaId"" = p.""EmpresaId"";");

            migrationBuilder.DropTable(
                name: "ConfiguracoesPix");
        }
    }
}
