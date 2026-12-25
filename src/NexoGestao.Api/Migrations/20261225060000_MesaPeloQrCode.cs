using System;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using NexoGestao.Api.Data;

#nullable disable

namespace NexoGestao.Api.Migrations
{
    // Mesa pelo QR Code: os pedidos da mesma mesa entram numa comanda só, o cliente chama o garçom ou pede a conta,
    // e o primeiro pedido da mesa pode esperar a equipe aceitar. Só colunas novas; nada existente muda.
    [DbContext(typeof(AppDbContext))]
    [Migration("20261225060000_MesaPeloQrCode")]
    public partial class MesaPeloQrCode : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(name: "PedidosNaMesa", table: "Comandas", type: "integer", nullable: false, defaultValue: 0);
            migrationBuilder.AddColumn<bool>(name: "AguardandoAceite", table: "Comandas", type: "boolean", nullable: false, defaultValue: false);
            migrationBuilder.AddColumn<DateTime>(name: "GarcomChamadoEm", table: "Comandas", type: "timestamp with time zone", nullable: true);
            migrationBuilder.AddColumn<DateTime>(name: "ContaPedidaEm", table: "Comandas", type: "timestamp with time zone", nullable: true);
            migrationBuilder.AddColumn<DateTime>(name: "ChamadoAtendidoEm", table: "Comandas", type: "timestamp with time zone", nullable: true);
            migrationBuilder.AddColumn<string>(name: "UltimaChaveDoPedido", table: "Comandas", type: "character varying(40)", maxLength: 40, nullable: true);
            migrationBuilder.AddColumn<bool>(name: "ConfirmarPrimeiroPedidoDaMesa", table: "ConfiguracoesPedidoOnline", type: "boolean", nullable: false, defaultValue: true);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "PedidosNaMesa", table: "Comandas");
            migrationBuilder.DropColumn(name: "AguardandoAceite", table: "Comandas");
            migrationBuilder.DropColumn(name: "GarcomChamadoEm", table: "Comandas");
            migrationBuilder.DropColumn(name: "ContaPedidaEm", table: "Comandas");
            migrationBuilder.DropColumn(name: "ChamadoAtendidoEm", table: "Comandas");
            migrationBuilder.DropColumn(name: "UltimaChaveDoPedido", table: "Comandas");
            migrationBuilder.DropColumn(name: "ConfirmarPrimeiroPedidoDaMesa", table: "ConfiguracoesPedidoOnline");
        }
    }
}
