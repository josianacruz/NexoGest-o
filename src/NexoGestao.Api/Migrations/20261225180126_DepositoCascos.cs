using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    /// <inheritdoc />
    public partial class DepositoCascos : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "TiposCasco",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    Nome = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    ValorGarantia = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    Ativo = table.Column<bool>(type: "boolean", nullable: false),
                    CriadoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TiposCasco", x => x.Id);
                    table.ForeignKey(
                        name: "FK_TiposCasco_Empresas_EmpresaId",
                        column: x => x.EmpresaId,
                        principalTable: "Empresas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "MovimentosCasco",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    TipoCascoId = table.Column<int>(type: "integer", nullable: false),
                    ClienteId = table.Column<int>(type: "integer", nullable: false),
                    Tipo = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: false),
                    Quantidade = table.Column<int>(type: "integer", nullable: false),
                    Garantia = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    FormaGarantia = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: true),
                    PrazoDevolucao = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    Observacao = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    UsuarioId = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    Data = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    ChaveEnvio = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MovimentosCasco", x => x.Id);
                    table.ForeignKey(
                        name: "FK_MovimentosCasco_Clientes_ClienteId",
                        column: x => x.ClienteId,
                        principalTable: "Clientes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_MovimentosCasco_Empresas_EmpresaId",
                        column: x => x.EmpresaId,
                        principalTable: "Empresas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_MovimentosCasco_TiposCasco_TipoCascoId",
                        column: x => x.TipoCascoId,
                        principalTable: "TiposCasco",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_MovimentosCasco_ClienteId",
                table: "MovimentosCasco",
                column: "ClienteId");

            migrationBuilder.CreateIndex(
                name: "IX_MovimentosCasco_EmpresaId_ChaveEnvio",
                table: "MovimentosCasco",
                columns: new[] { "EmpresaId", "ChaveEnvio" },
                unique: true,
                filter: "\"ChaveEnvio\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_MovimentosCasco_EmpresaId_ClienteId_TipoCascoId",
                table: "MovimentosCasco",
                columns: new[] { "EmpresaId", "ClienteId", "TipoCascoId" });

            migrationBuilder.CreateIndex(
                name: "IX_MovimentosCasco_TipoCascoId",
                table: "MovimentosCasco",
                column: "TipoCascoId");

            migrationBuilder.CreateIndex(
                name: "IX_TiposCasco_EmpresaId",
                table: "TiposCasco",
                column: "EmpresaId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "MovimentosCasco");

            migrationBuilder.DropTable(
                name: "TiposCasco");
        }
    }
}
