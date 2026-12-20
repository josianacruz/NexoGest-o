using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    /// <inheritdoc />
    public partial class AdicionaAvaliacaoPorFoto : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "ExigeAvaliacao",
                table: "Servicos",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateTable(
                name: "AvaliacoesServico",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    Token = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    ClienteId = table.Column<int>(type: "integer", nullable: false),
                    ServicoId = table.Column<int>(type: "integer", nullable: true),
                    ServicoNome = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    Comentario = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    Status = table.Column<int>(type: "integer", nullable: false),
                    ValorProposto = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: true),
                    DuracaoMinutos = table.Column<int>(type: "integer", nullable: true),
                    RespostaDona = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    ValidaAte = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    AgendamentoId = table.Column<int>(type: "integer", nullable: true),
                    DataCriacao = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    DataResposta = table.Column<DateTime>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AvaliacoesServico", x => x.Id);
                    table.ForeignKey(
                        name: "FK_AvaliacoesServico_Clientes_ClienteId",
                        column: x => x.ClienteId,
                        principalTable: "Clientes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_AvaliacoesServico_Empresas_EmpresaId",
                        column: x => x.EmpresaId,
                        principalTable: "Empresas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "FotosAvaliacao",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    AvaliacaoId = table.Column<int>(type: "integer", nullable: false),
                    ContentType = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    Dados = table.Column<byte[]>(type: "bytea", nullable: false),
                    DataCriacao = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FotosAvaliacao", x => x.Id);
                    table.ForeignKey(
                        name: "FK_FotosAvaliacao_AvaliacoesServico_AvaliacaoId",
                        column: x => x.AvaliacaoId,
                        principalTable: "AvaliacoesServico",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_AvaliacoesServico_ClienteId",
                table: "AvaliacoesServico",
                column: "ClienteId");

            migrationBuilder.CreateIndex(
                name: "IX_AvaliacoesServico_EmpresaId_Status_DataCriacao",
                table: "AvaliacoesServico",
                columns: new[] { "EmpresaId", "Status", "DataCriacao" });

            migrationBuilder.CreateIndex(
                name: "IX_AvaliacoesServico_Token",
                table: "AvaliacoesServico",
                column: "Token",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_FotosAvaliacao_AvaliacaoId",
                table: "FotosAvaliacao",
                column: "AvaliacaoId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "FotosAvaliacao");

            migrationBuilder.DropTable(
                name: "AvaliacoesServico");

            migrationBuilder.DropColumn(
                name: "ExigeAvaliacao",
                table: "Servicos");
        }
    }
}
