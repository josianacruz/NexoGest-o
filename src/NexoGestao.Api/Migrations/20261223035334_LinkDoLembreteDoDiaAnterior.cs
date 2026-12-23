using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    /// <inheritdoc />
    public partial class LinkDoLembreteDoDiaAnterior : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "LembreteEnviadoEm",
                table: "Agendamentos",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "RespostaCliente",
                table: "Agendamentos",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "RespostaClienteEm",
                table: "Agendamentos",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "TokenLembrete",
                table: "Agendamentos",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Agendamentos_TokenLembrete",
                table: "Agendamentos",
                column: "TokenLembrete",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Agendamentos_TokenLembrete",
                table: "Agendamentos");

            migrationBuilder.DropColumn(
                name: "LembreteEnviadoEm",
                table: "Agendamentos");

            migrationBuilder.DropColumn(
                name: "RespostaCliente",
                table: "Agendamentos");

            migrationBuilder.DropColumn(
                name: "RespostaClienteEm",
                table: "Agendamentos");

            migrationBuilder.DropColumn(
                name: "TokenLembrete",
                table: "Agendamentos");
        }
    }
}
