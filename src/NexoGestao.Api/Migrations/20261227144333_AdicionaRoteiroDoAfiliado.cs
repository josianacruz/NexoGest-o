using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    /// <inheritdoc />
    public partial class AdicionaRoteiroDoAfiliado : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Beneficio",
                table: "ProdutosAfiliados",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "OQueE",
                table: "ProdutosAfiliados",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Oferta",
                table: "ProdutosAfiliados",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ParaQuem",
                table: "ProdutosAfiliados",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Problema",
                table: "ProdutosAfiliados",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RoteiroCta",
                table: "ProdutosAfiliados",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RoteiroDesenvolvimento",
                table: "ProdutosAfiliados",
                type: "character varying(400)",
                maxLength: 400,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RoteiroGancho",
                table: "ProdutosAfiliados",
                type: "character varying(400)",
                maxLength: 400,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Beneficio",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "OQueE",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "Oferta",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "ParaQuem",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "Problema",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "RoteiroCta",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "RoteiroDesenvolvimento",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "RoteiroGancho",
                table: "ProdutosAfiliados");
        }
    }
}
