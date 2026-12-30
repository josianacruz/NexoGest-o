using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    /// <inheritdoc />
    public partial class ListaDeEspera : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "EntrouNoLugarDeId",
                table: "Agendamentos",
                type: "integer",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "EsperasAgenda",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    ClienteId = table.Column<int>(type: "integer", nullable: false),
                    ServicoId = table.Column<int>(type: "integer", nullable: true),
                    ServicoNome = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    DuracaoMinutos = table.Column<int>(type: "integer", nullable: false),
                    Valor = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    Dia = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    HoraDe = table.Column<string>(type: "character varying(5)", maxLength: 5, nullable: true),
                    HoraAte = table.Column<string>(type: "character varying(5)", maxLength: 5, nullable: true),
                    Status = table.Column<int>(type: "integer", nullable: false),
                    DataCriacao = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    DataSaida = table.Column<DateTime>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_EsperasAgenda", x => x.Id);
                    table.ForeignKey(
                        name: "FK_EsperasAgenda_Clientes_ClienteId",
                        column: x => x.ClienteId,
                        principalTable: "Clientes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_EsperasAgenda_Empresas_EmpresaId",
                        column: x => x.EmpresaId,
                        principalTable: "Empresas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "OfertasDeVaga",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    EsperaId = table.Column<int>(type: "integer", nullable: false),
                    AgendamentoCanceladoId = table.Column<int>(type: "integer", nullable: true),
                    DataHora = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    Token = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    Status = table.Column<int>(type: "integer", nullable: false),
                    CriadaEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    EnviadaEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    ExpiraEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    RespondidaEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    AgendamentoNovoId = table.Column<int>(type: "integer", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OfertasDeVaga", x => x.Id);
                    table.ForeignKey(
                        name: "FK_OfertasDeVaga_Empresas_EmpresaId",
                        column: x => x.EmpresaId,
                        principalTable: "Empresas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_OfertasDeVaga_EsperasAgenda_EsperaId",
                        column: x => x.EsperaId,
                        principalTable: "EsperasAgenda",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_EsperasAgenda_ClienteId",
                table: "EsperasAgenda",
                column: "ClienteId");

            migrationBuilder.CreateIndex(
                name: "IX_EsperasAgenda_EmpresaId_Status_DataCriacao",
                table: "EsperasAgenda",
                columns: new[] { "EmpresaId", "Status", "DataCriacao" });

            migrationBuilder.CreateIndex(
                name: "IX_OfertasDeVaga_EmpresaId_Status_DataHora",
                table: "OfertasDeVaga",
                columns: new[] { "EmpresaId", "Status", "DataHora" });

            migrationBuilder.CreateIndex(
                name: "IX_OfertasDeVaga_EsperaId",
                table: "OfertasDeVaga",
                column: "EsperaId");

            migrationBuilder.CreateIndex(
                name: "IX_OfertasDeVaga_Token",
                table: "OfertasDeVaga",
                column: "Token",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "OfertasDeVaga");

            migrationBuilder.DropTable(
                name: "EsperasAgenda");

            migrationBuilder.DropColumn(
                name: "EntrouNoLugarDeId",
                table: "Agendamentos");
        }
    }
}
