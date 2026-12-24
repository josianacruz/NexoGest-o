using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using NexoGestao.Api.Data;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    // Etapa 1: entidade Pedido independente (ligada à comanda quando aplicável), itens snapshot
    // e histórico imutável. Não altera Comandas/Vendas: estoque e caixa continuam como estão.
    // Backfill: um Pedido para cada comanda antiga com modalidade (site/caixa), itens copiados
    // como fotografia e status derivados da Etapa/Modo/Venda atuais. Comandas sem modalidade
    // (balcão/mesa antigas, salão) ficam como estão, sem Pedido inventado.
    [DbContext(typeof(AppDbContext))]
    [Migration("20261224190000_CriaPedidoIndependente")]
    public partial class CriaPedidoIndependente : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Pedidos",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    ComandaId = table.Column<int>(type: "integer", nullable: true),
                    Numero = table.Column<int>(type: "integer", nullable: false),
                    Origem = table.Column<int>(type: "integer", nullable: false),
                    Modalidade = table.Column<int>(type: "integer", nullable: false),
                    Producao = table.Column<int>(type: "integer", nullable: false),
                    Destino = table.Column<int>(type: "integer", nullable: false),
                    Pagamento = table.Column<int>(type: "integer", nullable: false),
                    NomeCliente = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: true),
                    Celular = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: true),
                    Mesa = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: true),
                    Endereco = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    Observacao = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    CriadoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    AtualizadoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Pedidos", x => x.Id);
                    table.ForeignKey("FK_Pedidos_Comandas_ComandaId", x => x.ComandaId, "Comandas", "Id", onDelete: ReferentialAction.SetNull);
                    table.ForeignKey("FK_Pedidos_Empresas_EmpresaId", x => x.EmpresaId, "Empresas", "Id", onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "ItensPedido",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    PedidoId = table.Column<int>(type: "integer", nullable: false),
                    ProdutoId = table.Column<int>(type: "integer", nullable: true),
                    Nome = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    Quantidade = table.Column<int>(type: "integer", nullable: false),
                    PrecoUnitario = table.Column<decimal>(type: "numeric", nullable: false),
                    Observacao = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ItensPedido", x => x.Id);
                    table.ForeignKey("FK_ItensPedido_Pedidos_PedidoId", x => x.PedidoId, "Pedidos", "Id", onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "HistoricosPedido",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    EmpresaId = table.Column<int>(type: "integer", nullable: false),
                    PedidoId = table.Column<int>(type: "integer", nullable: false),
                    Campo = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    De = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: true),
                    Para = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    UsuarioId = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: true),
                    CriadoEm = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_HistoricosPedido", x => x.Id);
                    table.ForeignKey("FK_HistoricosPedido_Pedidos_PedidoId", x => x.PedidoId, "Pedidos", "Id", onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex("IX_Pedidos_ComandaId", "Pedidos", "ComandaId");
            migrationBuilder.CreateIndex("IX_Pedidos_EmpresaId_Numero", "Pedidos", new[] { "EmpresaId", "Numero" }, unique: true);
            migrationBuilder.CreateIndex("IX_Pedidos_EmpresaId_Producao", "Pedidos", new[] { "EmpresaId", "Producao" });
            migrationBuilder.CreateIndex("IX_ItensPedido_PedidoId", "ItensPedido", "PedidoId");
            migrationBuilder.CreateIndex("IX_HistoricosPedido_PedidoId_CriadoEm", "HistoricosPedido", new[] { "PedidoId", "CriadoEm" });

            // Backfill dos pedidos antigos. Etapa: 0 Recebido, 1 Preparando, 2 Pronto, 3 Entregue,
            // 4 AguardandoMotoboy. Modo: 0 NoLocal, 1 Retirar, 2 Entrega.
            migrationBuilder.Sql(
                """
                INSERT INTO "Pedidos" ("EmpresaId", "ComandaId", "Numero", "Origem", "Modalidade",
                    "Producao", "Destino", "Pagamento", "NomeCliente", "Celular", "Mesa", "Endereco",
                    "Observacao", "CriadoEm", "AtualizadoEm")
                SELECT c."EmpresaId", c."Id", c."Numero", c."Origem", COALESCE(c."Modo", 0),
                    CASE c."Etapa" WHEN 0 THEN 0 WHEN 1 THEN 1 ELSE 2 END,
                    CASE c."Etapa"
                        WHEN 4 THEN 5
                        WHEN 2 THEN CASE c."Modo" WHEN 2 THEN 7 WHEN 1 THEN 3 ELSE 1 END
                        WHEN 3 THEN CASE c."Modo" WHEN 2 THEN 8 WHEN 1 THEN 4 ELSE 2 END
                        ELSE 0 END,
                    CASE
                        WHEN v."Id" IS NULL THEN 0
                        WHEN v."Cancelada" THEN 3
                        WHEN COALESCE(v."SaldoDevedor", 0) > 0 AND COALESCE(v."ValorRecebido", 0) > 0 THEN 2
                        WHEN COALESCE(v."SaldoDevedor", 0) > 0 THEN 0
                        ELSE 1 END,
                    LEFT(c."NomeCliente", 80), c."Celular", c."Mesa", c."Endereco", c."Observacao",
                    c."DataAbertura", c."DataAbertura"
                FROM "Comandas" c
                LEFT JOIN "Vendas" v ON v."Id" = c."VendaId"
                ;
                """);

            migrationBuilder.Sql(
                """
                INSERT INTO "ItensPedido" ("EmpresaId", "PedidoId", "ProdutoId", "Nome", "Quantidade", "PrecoUnitario", "Observacao")
                SELECT p."EmpresaId", p."Id", i."ProdutoId", LEFT(pr."Nome", 120), i."Quantidade", pr."Preco", NULL
                FROM "Pedidos" p
                JOIN "ItensComanda" i ON i."ComandaId" = p."ComandaId"
                JOIN "Produtos" pr ON pr."Id" = i."ProdutoId";
                """);

            migrationBuilder.Sql(
                """
                INSERT INTO "HistoricosPedido" ("EmpresaId", "PedidoId", "Campo", "De", "Para", "UsuarioId", "CriadoEm")
                SELECT "EmpresaId", "Id", 'Criacao', NULL, 'MigracaoComandaAntiga', NULL, "CriadoEm"
                FROM "Pedidos";
                """);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable("HistoricosPedido");
            migrationBuilder.DropTable("ItensPedido");
            migrationBuilder.DropTable("Pedidos");
        }
    }
}
