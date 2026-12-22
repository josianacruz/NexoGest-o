using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    /// <inheritdoc />
    public partial class TrocaShopeePorTikTokShop : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ConfiguracoesAfiliados");

            migrationBuilder.DropTable(
                name: "ConteudosAfiliados");

            migrationBuilder.DropTable(
                name: "ProdutoAfiliadoSnapshots");

            migrationBuilder.DropTable(
                name: "RadarConsultas");

            migrationBuilder.DropTable(
                name: "RadarExecucoes");

            migrationBuilder.DropTable(
                name: "VideosAfiliados");

            migrationBuilder.DropTable(
                name: "WorkerCredenciais");

            migrationBuilder.DropIndex(
                name: "IX_ProdutosAfiliados_EmpresaId_LinkOriginal",
                table: "ProdutosAfiliados");

            migrationBuilder.DropIndex(
                name: "IX_ProdutosAfiliados_EmpresaId_ShopId_ItemId",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "Ativo",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "Avaliacao",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "Categoria",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "ComissaoShopeePercentual",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "ComissaoValor",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "ComissaoVendedorPercentual",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "DataConsultaFonte",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "DataImportacao",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "FimOferta",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "FonteDescoberta",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "InicioOferta",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "ItemId",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "LinkAfiliado",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "LinkOriginal",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "MotivoSelecao",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "NomeLoja",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "OrigemDados",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "ShopId",
                table: "ProdutosAfiliados");

            migrationBuilder.RenameColumn(
                name: "UltimaConsultaApi",
                table: "ProdutosAfiliados",
                newName: "PostadoEm");

            migrationBuilder.RenameColumn(
                name: "Origem",
                table: "ProdutosAfiliados",
                newName: "Status");

            migrationBuilder.AlterColumn<string>(
                name: "Nome",
                table: "ProdutosAfiliados",
                type: "character varying(200)",
                maxLength: 200,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.AlterColumn<string>(
                name: "ImagemUrl",
                table: "ProdutosAfiliados",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true,
                oldClrType: typeof(string),
                oldType: "text",
                oldNullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Caracteristicas",
                table: "ProdutosAfiliados",
                type: "character varying(2000)",
                maxLength: 2000,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Link",
                table: "ProdutosAfiliados",
                type: "character varying(500)",
                maxLength: 500,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "Nicho",
                table: "ProdutosAfiliados",
                type: "character varying(40)",
                maxLength: 40,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "ProdutoTikTokId",
                table: "ProdutosAfiliados",
                type: "character varying(30)",
                maxLength: 30,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_ProdutosAfiliados_EmpresaId_Nicho",
                table: "ProdutosAfiliados",
                columns: new[] { "EmpresaId", "Nicho" });

            migrationBuilder.CreateIndex(
                name: "IX_ProdutosAfiliados_EmpresaId_ProdutoTikTokId",
                table: "ProdutosAfiliados",
                columns: new[] { "EmpresaId", "ProdutoTikTokId" },
                unique: true,
                filter: "\"ProdutoTikTokId\" IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_ProdutosAfiliados_EmpresaId_Nicho",
                table: "ProdutosAfiliados");

            migrationBuilder.DropIndex(
                name: "IX_ProdutosAfiliados_EmpresaId_ProdutoTikTokId",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "Caracteristicas",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "Link",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "Nicho",
                table: "ProdutosAfiliados");

            migrationBuilder.DropColumn(
                name: "ProdutoTikTokId",
                table: "ProdutosAfiliados");

            migrationBuilder.RenameColumn(
                name: "Status",
                table: "ProdutosAfiliados",
                newName: "Origem");

            migrationBuilder.RenameColumn(
                name: "PostadoEm",
                table: "ProdutosAfiliados",
                newName: "UltimaConsultaApi");

            migrationBuilder.AlterColumn<string>(
                name: "Nome",
                table: "ProdutosAfiliados",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(200)",
                oldMaxLength: 200);

            migrationBuilder.AlterColumn<string>(
                name: "ImagemUrl",
                table: "ProdutosAfiliados",
                type: "text",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "character varying(500)",
                oldMaxLength: 500,
                oldNullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "Ativo",
                table: "ProdutosAfiliados",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<double>(
                name: "Avaliacao",
                table: "ProdutosAfiliados",
                type: "double precision",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Categoria",
                table: "ProdutosAfiliados",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "ComissaoShopeePercentual",
                table: "ProdutosAfiliados",
                type: "numeric",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "ComissaoValor",
                table: "ProdutosAfiliados",
                type: "numeric",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "ComissaoVendedorPercentual",
                table: "ProdutosAfiliados",
                type: "numeric",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "DataConsultaFonte",
                table: "ProdutosAfiliados",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "DataImportacao",
                table: "ProdutosAfiliados",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "FimOferta",
                table: "ProdutosAfiliados",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "FonteDescoberta",
                table: "ProdutosAfiliados",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "InicioOferta",
                table: "ProdutosAfiliados",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "ItemId",
                table: "ProdutosAfiliados",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LinkAfiliado",
                table: "ProdutosAfiliados",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LinkOriginal",
                table: "ProdutosAfiliados",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "MotivoSelecao",
                table: "ProdutosAfiliados",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "NomeLoja",
                table: "ProdutosAfiliados",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "OrigemDados",
                table: "ProdutosAfiliados",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "ShopId",
                table: "ProdutosAfiliados",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "ConfiguracoesAfiliados",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    ApiOficialHabilitada = table.Column<bool>(type: "boolean", nullable: false),
                    AppIdCriptografado = table.Column<string>(type: "text", nullable: true),
                    AppSecretCriptografado = table.Column<string>(type: "text", nullable: true),
                    AtualizadoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    IdAfiliado = table.Column<string>(type: "text", nullable: true),
                    RadarAtivo = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ConfiguracoesAfiliados", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ConfiguracoesAfiliados_Empresas_EmpresaId",
                        column: x => x.EmpresaId,
                        principalTable: "Empresas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "ConteudosAfiliados",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    ProdutoAfiliadoId = table.Column<int>(type: "integer", nullable: false),
                    Abordagem = table.Column<int>(type: "integer", nullable: false),
                    ChamadaParaCompra = table.Column<string>(type: "text", nullable: false),
                    DataGeracao = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    Hashtags = table.Column<string>(type: "text", nullable: false),
                    Legenda = table.Column<string>(type: "text", nullable: false),
                    MensagemErro = table.Column<string>(type: "text", nullable: true),
                    Roteiro = table.Column<string>(type: "text", nullable: false),
                    Status = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ConteudosAfiliados", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ConteudosAfiliados_Empresas_EmpresaId",
                        column: x => x.EmpresaId,
                        principalTable: "Empresas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_ConteudosAfiliados_ProdutosAfiliados_ProdutoAfiliadoId",
                        column: x => x.ProdutoAfiliadoId,
                        principalTable: "ProdutosAfiliados",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "ProdutoAfiliadoSnapshots",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    ProdutoAfiliadoId = table.Column<int>(type: "integer", nullable: false),
                    ComissaoPercentual = table.Column<decimal>(type: "numeric", nullable: true),
                    ComissaoShopeePercentual = table.Column<decimal>(type: "numeric", nullable: true),
                    ComissaoValor = table.Column<decimal>(type: "numeric", nullable: true),
                    ComissaoVendedorPercentual = table.Column<decimal>(type: "numeric", nullable: true),
                    DataConsulta = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    FimOferta = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    Fonte = table.Column<string>(type: "text", nullable: false),
                    InicioOferta = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    Preco = table.Column<decimal>(type: "numeric", nullable: true),
                    Vendas = table.Column<int>(type: "integer", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProdutoAfiliadoSnapshots", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ProdutoAfiliadoSnapshots_ProdutosAfiliados_ProdutoAfiliadoId",
                        column: x => x.ProdutoAfiliadoId,
                        principalTable: "ProdutosAfiliados",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "RadarConsultas",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    Ativa = table.Column<bool>(type: "boolean", nullable: false),
                    ComissaoMinimaPercentual = table.Column<decimal>(type: "numeric", nullable: true),
                    CriadaEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    MaximoProdutos = table.Column<int>(type: "integer", nullable: false),
                    Nome = table.Column<string>(type: "text", nullable: false),
                    Ordenacao = table.Column<int>(type: "integer", nullable: false),
                    PalavraChave = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RadarConsultas", x => x.Id);
                    table.ForeignKey(
                        name: "FK_RadarConsultas_Empresas_EmpresaId",
                        column: x => x.EmpresaId,
                        principalTable: "Empresas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "RadarExecucoes",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    AmostraBruta = table.Column<string>(type: "text", nullable: true),
                    Atualizados = table.Column<int>(type: "integer", nullable: false),
                    Chamadas = table.Column<int>(type: "integer", nullable: false),
                    Consultados = table.Column<int>(type: "integer", nullable: false),
                    Consultas = table.Column<int>(type: "integer", nullable: false),
                    Fim = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    Inicio = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    Mensagem = table.Column<string>(type: "text", nullable: true),
                    Novos = table.Column<int>(type: "integer", nullable: false),
                    Origem = table.Column<string>(type: "text", nullable: false),
                    Status = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RadarExecucoes", x => x.Id);
                    table.ForeignKey(
                        name: "FK_RadarExecucoes_Empresas_EmpresaId",
                        column: x => x.EmpresaId,
                        principalTable: "Empresas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "VideosAfiliados",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    ProdutoAfiliadoId = table.Column<int>(type: "integer", nullable: false),
                    ArquivoLocal = table.Column<string>(type: "text", nullable: true),
                    ArquivoRelativo = table.Column<string>(type: "text", nullable: true),
                    AtualizadoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    CategoriaDetectada = table.Column<string>(type: "text", nullable: true),
                    CriadoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    DuracaoSegundos = table.Column<double>(type: "double precision", nullable: true),
                    Hashtags = table.Column<string>(type: "text", nullable: true),
                    LeaseAte = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    Legenda = table.Column<string>(type: "text", nullable: true),
                    MateriaisJson = table.Column<string>(type: "text", nullable: true),
                    MateriaisLidosEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    Mensagem = table.Column<string>(type: "text", nullable: true),
                    Modo = table.Column<string>(type: "text", nullable: false),
                    MusicaCredito = table.Column<string>(type: "text", nullable: true),
                    ObservacaoRevisao = table.Column<string>(type: "text", nullable: true),
                    RoteiroJson = table.Column<string>(type: "text", nullable: true),
                    Status = table.Column<int>(type: "integer", nullable: false),
                    TamanhoBytes = table.Column<long>(type: "bigint", nullable: true),
                    TempoProcessamentoSegundos = table.Column<double>(type: "double precision", nullable: true),
                    Tentativas = table.Column<int>(type: "integer", nullable: false),
                    VersaoRoteiro = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_VideosAfiliados", x => x.Id);
                    table.ForeignKey(
                        name: "FK_VideosAfiliados_Empresas_EmpresaId",
                        column: x => x.EmpresaId,
                        principalTable: "Empresas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_VideosAfiliados_ProdutosAfiliados_ProdutoAfiliadoId",
                        column: x => x.ProdutoAfiliadoId,
                        principalTable: "ProdutosAfiliados",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "WorkerCredenciais",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    CriadaEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    EspacoLivreBytes = table.Column<long>(type: "bigint", nullable: true),
                    EspacoUsadoBytes = table.Column<long>(type: "bigint", nullable: true),
                    Maquina = table.Column<string>(type: "text", nullable: true),
                    Nome = table.Column<string>(type: "text", nullable: false),
                    Pasta = table.Column<string>(type: "text", nullable: true),
                    Prefixo = table.Column<string>(type: "text", nullable: false),
                    RevogadaEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    TokenHash = table.Column<string>(type: "text", nullable: false),
                    UltimoContato = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    Versao = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_WorkerCredenciais", x => x.Id);
                    table.ForeignKey(
                        name: "FK_WorkerCredenciais_Empresas_EmpresaId",
                        column: x => x.EmpresaId,
                        principalTable: "Empresas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ProdutosAfiliados_EmpresaId_LinkOriginal",
                table: "ProdutosAfiliados",
                columns: new[] { "EmpresaId", "LinkOriginal" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ProdutosAfiliados_EmpresaId_ShopId_ItemId",
                table: "ProdutosAfiliados",
                columns: new[] { "EmpresaId", "ShopId", "ItemId" },
                unique: true,
                filter: "\"ItemId\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_ConfiguracoesAfiliados_EmpresaId",
                table: "ConfiguracoesAfiliados",
                column: "EmpresaId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ConteudosAfiliados_EmpresaId",
                table: "ConteudosAfiliados",
                column: "EmpresaId");

            migrationBuilder.CreateIndex(
                name: "IX_ConteudosAfiliados_ProdutoAfiliadoId",
                table: "ConteudosAfiliados",
                column: "ProdutoAfiliadoId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ProdutoAfiliadoSnapshots_ProdutoAfiliadoId_DataConsulta",
                table: "ProdutoAfiliadoSnapshots",
                columns: new[] { "ProdutoAfiliadoId", "DataConsulta" });

            migrationBuilder.CreateIndex(
                name: "IX_RadarConsultas_EmpresaId",
                table: "RadarConsultas",
                column: "EmpresaId");

            migrationBuilder.CreateIndex(
                name: "IX_RadarExecucoes_EmpresaId_Inicio",
                table: "RadarExecucoes",
                columns: new[] { "EmpresaId", "Inicio" });

            migrationBuilder.CreateIndex(
                name: "IX_VideosAfiliados_EmpresaId_Status",
                table: "VideosAfiliados",
                columns: new[] { "EmpresaId", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_VideosAfiliados_ProdutoAfiliadoId",
                table: "VideosAfiliados",
                column: "ProdutoAfiliadoId");

            migrationBuilder.CreateIndex(
                name: "IX_WorkerCredenciais_EmpresaId",
                table: "WorkerCredenciais",
                column: "EmpresaId");

            migrationBuilder.CreateIndex(
                name: "IX_WorkerCredenciais_TokenHash",
                table: "WorkerCredenciais",
                column: "TokenHash",
                unique: true);
        }
    }
}
