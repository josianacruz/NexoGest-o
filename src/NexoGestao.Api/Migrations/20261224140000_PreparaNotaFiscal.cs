using System;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using NexoGestao.Api.Data;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    // Nota fiscal preparada e desligada: configuração da loja, status do cupom por venda e NCM no produto.
    // Nenhuma loja emite até ligar na tela e completar CNPJ, IE, CSC, certificado A1 e token do provedor.
    [DbContext(typeof(AppDbContext))]
    [Migration("20261224140000_PreparaNotaFiscal")]
    public partial class PreparaNotaFiscal : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Ncm",
                table: "Produtos",
                type: "character varying(8)",
                maxLength: 8,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "ConfiguracoesFiscais",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    Habilitado = table.Column<bool>(type: "boolean", nullable: false),
                    Provedor = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    Ambiente = table.Column<int>(type: "integer", nullable: false),
                    Cnpj = table.Column<string>(type: "character varying(14)", maxLength: 14, nullable: true),
                    InscricaoEstadual = table.Column<string>(type: "character varying(14)", maxLength: 14, nullable: true),
                    RazaoSocial = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: true),
                    RegimeTributario = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: true),
                    Serie = table.Column<int>(type: "integer", nullable: false),
                    CscId = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: true),
                    CscCriptografado = table.Column<string>(type: "text", nullable: true),
                    CertificadoCriptografado = table.Column<string>(type: "text", nullable: true),
                    CertificadoNome = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: true),
                    CertificadoValidoAte = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    TokenProvedorCriptografado = table.Column<string>(type: "text", nullable: true),
                    AtualizadoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ConfiguracoesFiscais", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ConfiguracoesFiscais_Empresas_EmpresaId",
                        column: x => x.EmpresaId,
                        principalTable: "Empresas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "NotasFiscaisVenda",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    VendaId = table.Column<int>(type: "integer", nullable: false),
                    Modelo = table.Column<int>(type: "integer", nullable: false),
                    Status = table.Column<int>(type: "integer", nullable: false),
                    Numero = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: true),
                    Serie = table.Column<int>(type: "integer", nullable: true),
                    ChaveAcesso = table.Column<string>(type: "character varying(44)", maxLength: 44, nullable: true),
                    Protocolo = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: true),
                    UrlDanfe = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    UrlXml = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    Mensagem = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    Tentativas = table.Column<int>(type: "integer", nullable: false),
                    CriadoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    AtualizadoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_NotasFiscaisVenda", x => x.Id);
                    table.ForeignKey(
                        name: "FK_NotasFiscaisVenda_Empresas_EmpresaId",
                        column: x => x.EmpresaId,
                        principalTable: "Empresas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_NotasFiscaisVenda_Vendas_VendaId",
                        column: x => x.VendaId,
                        principalTable: "Vendas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ConfiguracoesFiscais_EmpresaId",
                table: "ConfiguracoesFiscais",
                column: "EmpresaId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_NotasFiscaisVenda_EmpresaId",
                table: "NotasFiscaisVenda",
                column: "EmpresaId");

            migrationBuilder.CreateIndex(
                name: "IX_NotasFiscaisVenda_VendaId",
                table: "NotasFiscaisVenda",
                column: "VendaId",
                unique: true);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(name: "NotasFiscaisVenda");
            migrationBuilder.DropTable(name: "ConfiguracoesFiscais");
            migrationBuilder.DropColumn(name: "Ncm", table: "Produtos");
        }
    }
}
