using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    /// <inheritdoc />
    // Auditoria de segurança, etapa 2: de onde veio cada entrada (IP, aparelho, cidade, estado e país). Só acrescenta
    // colunas que podem ficar vazias; nada é apagado nem alterado.
    public partial class AdicionaLocalDoAcesso : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Aparelho",
                table: "RegistrosAcesso",
                type: "character varying(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Cidade",
                table: "RegistrosAcesso",
                type: "character varying(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Estado",
                table: "RegistrosAcesso",
                type: "character varying(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Ip",
                table: "RegistrosAcesso",
                type: "character varying(45)",
                maxLength: 45,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Pais",
                table: "RegistrosAcesso",
                type: "character varying(60)",
                maxLength: 60,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Aparelho",
                table: "RegistrosAcesso");

            migrationBuilder.DropColumn(
                name: "Cidade",
                table: "RegistrosAcesso");

            migrationBuilder.DropColumn(
                name: "Estado",
                table: "RegistrosAcesso");

            migrationBuilder.DropColumn(
                name: "Ip",
                table: "RegistrosAcesso");

            migrationBuilder.DropColumn(
                name: "Pais",
                table: "RegistrosAcesso");
        }
    }
}
