using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    /// <inheritdoc />
    public partial class EtapasEEntregasDoPedido : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CodigoEntregador",
                table: "Comandas",
                type: "character varying(40)",
                maxLength: 40,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Entregador",
                table: "Comandas",
                type: "character varying(60)",
                maxLength: 60,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "EntregueEm",
                table: "Comandas",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Etapa",
                table: "Comandas",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<DateTime>(
                name: "PreparandoEm",
                table: "Comandas",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "SaiuEm",
                table: "Comandas",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Comandas_CodigoEntregador",
                table: "Comandas",
                column: "CodigoEntregador",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Comandas_CodigoEntregador",
                table: "Comandas");

            migrationBuilder.DropColumn(
                name: "CodigoEntregador",
                table: "Comandas");

            migrationBuilder.DropColumn(
                name: "Entregador",
                table: "Comandas");

            migrationBuilder.DropColumn(
                name: "EntregueEm",
                table: "Comandas");

            migrationBuilder.DropColumn(
                name: "Etapa",
                table: "Comandas");

            migrationBuilder.DropColumn(
                name: "PreparandoEm",
                table: "Comandas");

            migrationBuilder.DropColumn(
                name: "SaiuEm",
                table: "Comandas");
        }
    }
}
