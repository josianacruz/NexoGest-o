using System;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using NexoGestao.Api.Data;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    // Reforma tributária e NCM: CEST no produto; padrão de CST/cClassTrib e dados do Simples (NT 2026.005) na
    // configuração fiscal da loja; e as tabelas oficiais do NCM (iguais para todas as lojas, sem dado de loja).
    // Só acrescenta: nenhuma coluna existente muda e nenhum dado é apagado.
    [DbContext(typeof(AppDbContext))]
    [Migration("20270101030000_ReformaTributariaNcm")]
    public partial class ReformaTributariaNcm : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(name: "Cest", table: "Produtos", type: "character varying(7)", maxLength: 7, nullable: true);

            migrationBuilder.AddColumn<string>(name: "CstIbsCbsPadrao", table: "ConfiguracoesFiscais", type: "character varying(3)", maxLength: 3, nullable: true);
            migrationBuilder.AddColumn<string>(name: "CClassTribPadrao", table: "ConfiguracoesFiscais", type: "character varying(6)", maxLength: 6, nullable: true);
            migrationBuilder.AddColumn<string>(name: "CAtivSN", table: "ConfiguracoesFiscais", type: "character varying(2)", maxLength: 2, nullable: true);
            migrationBuilder.AddColumn<bool>(name: "RegimeRegularIbsCbs", table: "ConfiguracoesFiscais", type: "boolean", nullable: false, defaultValue: false);
            migrationBuilder.AddColumn<decimal>(name: "AliquotaIbsSimples", table: "ConfiguracoesFiscais", type: "numeric(7,4)", precision: 7, scale: 4, nullable: true);
            migrationBuilder.AddColumn<decimal>(name: "AliquotaCbsSimples", table: "ConfiguracoesFiscais", type: "numeric(7,4)", precision: 7, scale: 4, nullable: true);

            migrationBuilder.CreateTable(
                name: "NcmsOficiais",
                columns: table => new
                {
                    Codigo = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: false),
                    Descricao = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: false),
                    DescricaoItem = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    Inicio = table.Column<DateOnly>(type: "date", nullable: true),
                    Fim = table.Column<DateOnly>(type: "date", nullable: true),
                },
                constraints: table => table.PrimaryKey("PK_NcmsOficiais", x => x.Codigo));

            migrationBuilder.CreateTable(
                name: "TabelasNcmVersao",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", Npgsql.EntityFrameworkCore.PostgreSQL.Metadata.NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    Vigencia = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: true),
                    Ato = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: true),
                    Quantidade = table.Column<int>(type: "integer", nullable: false),
                    ImportadoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    UltimaTentativa = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    UltimoErro = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true),
                },
                constraints: table => table.PrimaryKey("PK_TabelasNcmVersao", x => x.Id));
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(name: "NcmsOficiais");
            migrationBuilder.DropTable(name: "TabelasNcmVersao");
            migrationBuilder.DropColumn(name: "Cest", table: "Produtos");
            migrationBuilder.DropColumn(name: "CstIbsCbsPadrao", table: "ConfiguracoesFiscais");
            migrationBuilder.DropColumn(name: "CClassTribPadrao", table: "ConfiguracoesFiscais");
            migrationBuilder.DropColumn(name: "CAtivSN", table: "ConfiguracoesFiscais");
            migrationBuilder.DropColumn(name: "RegimeRegularIbsCbs", table: "ConfiguracoesFiscais");
            migrationBuilder.DropColumn(name: "AliquotaIbsSimples", table: "ConfiguracoesFiscais");
            migrationBuilder.DropColumn(name: "AliquotaCbsSimples", table: "ConfiguracoesFiscais");
        }
    }
}
