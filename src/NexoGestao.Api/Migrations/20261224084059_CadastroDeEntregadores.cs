using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    /// <inheritdoc />
    public partial class CadastroDeEntregadores : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "EntregadorId",
                table: "Comandas",
                type: "integer",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "Entregadores",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    Nome = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    Telefone = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    Ativo = table.Column<bool>(type: "boolean", nullable: false),
                    CriadoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Entregadores", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Entregadores_Empresas_EmpresaId",
                        column: x => x.EmpresaId,
                        principalTable: "Empresas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Comandas_EntregadorId",
                table: "Comandas",
                column: "EntregadorId");

            migrationBuilder.CreateIndex(
                name: "IX_Entregadores_EmpresaId",
                table: "Entregadores",
                column: "EmpresaId");

            migrationBuilder.AddForeignKey(
                name: "FK_Comandas_Entregadores_EntregadorId",
                table: "Comandas",
                column: "EntregadorId",
                principalTable: "Entregadores",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Comandas_Entregadores_EntregadorId",
                table: "Comandas");

            migrationBuilder.DropTable(
                name: "Entregadores");

            migrationBuilder.DropIndex(
                name: "IX_Comandas_EntregadorId",
                table: "Comandas");

            migrationBuilder.DropColumn(
                name: "EntregadorId",
                table: "Comandas");
        }
    }
}
