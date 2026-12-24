using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Data;

// Loja de demonstração "Depósito GM", criada direto no banco (pedido da administradora em 24/12/2026)
// para mostrar o sistema a um depósito de bebidas: produtos, estoque, caixa, vendas e entregas de exemplo.
//
// Idempotente e sem tocar nas outras lojas:
// - Se a loja já existe com produtos, não faz nada.
// - Se existe vazia (criada na tela), só completa com os dados de demonstração.
// - Se foi apagada depois de criada, o registro de cadastro impede recriar sozinha.
// - Sem usuária administradora cadastrada (Admin:Emails), não cria nada.
public static class SeedDepositoGm
{
    public const string NomeDaLoja = "Depósito GM";

    public static async Task GarantirAsync(AppDbContext db, IConfiguration configuracao, ILogger? log = null)
    {
        try
        {
            var empresa = await db.Empresas.FirstOrDefaultAsync(e => e.Nome == NomeDaLoja);
            if (empresa is not null && await db.Produtos.IgnoreQueryFilters().AnyAsync(p => p.EmpresaId == empresa.Id))
                return;

            if (empresa is null && await db.RegistrosAcesso.AnyAsync(r => r.Tipo == TipoAcesso.LojaCadastrada && r.EmpresaNome == NomeDaLoja))
                return; // já existiu e foi apagada: não recria

            var emailsAdmin = AdminMaster.Lista(configuracao);
            var dona = emailsAdmin.Count == 0
                ? null
                : await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Email != null && emailsAdmin.Contains(u.Email));
            if (dona is null)
                return;

            await using var transacao = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync() : null;

            empresa ??= new Empresa
            {
                Nome = NomeDaLoja,
                Segmento = "Depósito de bebidas",
                ComandasHabilitadas = true,
                TipoNegocio = TipoNegocio.Comercio,
                Nicho = NichoLoja.Outros,
                TesteAte = null,
                Bloqueada = false,
            };
            if (empresa.Id == 0)
                db.Empresas.Add(empresa);
            await db.SaveChangesAsync();

            if (!await db.MembrosEmpresa.AnyAsync(m => m.EmpresaId == empresa.Id && m.UsuarioId == dona.Id))
                db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = dona.Id, EmpresaId = empresa.Id, Papel = PapelUsuario.Dono });

            foreach (var modulo in PerfisDeAcesso.Modulos["Deposito"])
            {
                if (!await db.ModulosEmpresa.AnyAsync(m => m.EmpresaId == empresa.Id && m.Modulo == modulo))
                    db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = empresa.Id, Modulo = modulo, Habilitado = true });
            }

            if (!await db.ConfiguracoesPedidoOnline.AnyAsync(c => c.EmpresaId == empresa.Id))
            {
                db.ConfiguracoesPedidoOnline.Add(new ConfiguracaoPedidoOnline
                {
                    EmpresaId = empresa.Id,
                    Ativo = true,
                    AceitaNoLocal = true,
                    AceitaRetirar = true,
                    AceitaEntrega = true,
                    Aviso = "Taxa de entrega combinada no WhatsApp conforme o bairro.",
                });
            }

            var produtos = ProdutosDeExemplo(empresa.Id);
            db.Produtos.AddRange(produtos);

            var clientes = new[]
            {
                new Cliente { EmpresaId = empresa.Id, Nome = "Carlos Silva", Telefone = "16999990001" },
                new Cliente { EmpresaId = empresa.Id, Nome = "Maria Souza", Telefone = "16999990002" },
                new Cliente { EmpresaId = empresa.Id, Nome = "João Pereira", Telefone = "16999990003" },
                new Cliente { EmpresaId = empresa.Id, Nome = "Ana Oliveira", Telefone = "16999990004" },
            };
            db.Clientes.AddRange(clientes);

            var entregador = new Entregador { EmpresaId = empresa.Id, Nome = "Motoboy demonstração", Telefone = "5516999990009" };
            db.Entregadores.Add(entregador);

            var hojeSp = DateTime.UtcNow.AddHours(-3).Date;
            DateTime As(int diasAtras, int hora, int minuto = 0) =>
                DateTime.SpecifyKind(hojeSp.AddDays(-diasAtras).AddHours(hora + 3).AddMinutes(minuto), DateTimeKind.Utc);

            var caixaOntem = new Caixa
            {
                EmpresaId = empresa.Id, AbertoEm = As(1, 8), AbertoPor = "Demonstração", ValorAbertura = 150m,
                FechadoEm = As(1, 22), FechadoPor = "Demonstração",
            };
            var caixaHoje = new Caixa
            {
                EmpresaId = empresa.Id, AbertoEm = As(0, 8), AbertoPor = "Demonstração", ValorAbertura = 150m,
            };
            db.Caixas.AddRange(caixaOntem, caixaHoje);
            await db.SaveChangesAsync();

            Produto P(string nome) => produtos.First(p => p.Nome == nome);
            Venda CriarVenda(int diasAtras, int hora, string forma, Cliente? cliente, params (string Nome, int Qtd)[] itens)
            {
                var venda = new Venda
                {
                    EmpresaId = empresa.Id,
                    ClienteId = cliente?.Id,
                    FormaPagamento = forma,
                    Data = As(diasAtras, hora),
                    CaixaId = diasAtras == 0 ? caixaHoje.Id : caixaOntem.Id,
                };
                foreach (var (nome, qtd) in itens)
                {
                    var produto = P(nome);
                    venda.Itens.Add(new ItemVenda { ProdutoId = produto.Id, Quantidade = qtd, PrecoUnitario = produto.Preco });
                    venda.Total += produto.Preco * qtd;
                }
                if (forma == "Dinheiro")
                {
                    venda.ValorRecebido = Math.Ceiling(venda.Total / 10m) * 10m;
                    venda.Troco = venda.ValorRecebido - venda.Total;
                }
                return venda;
            }

            db.Vendas.AddRange(
                CriarVenda((1, 10, "PIX", clientes[0], ("Cerveja lata 350ml", 12), ("Gelo 5kg", 1)),
                CriarVenda((1, 13, "Dinheiro", null, ("Refrigerante 2L", 2), ("Água mineral 500ml", 6)),
                CriarVenda((1, 17, "Crédito", clientes[1], ("Whisky 1L", 1), ("Energético lata 473ml", 4), ("Gelo 5kg", 1)),
                CriarVenda((1, 20, "PIX", clientes[2], ("Cerveja long neck 330ml", 6), ("Vinho tinto 750ml", 1)),
                CriarVenda((0, 9, "Dinheiro", null, ("Cerveja lata 350ml", 6)),
                CriarVenda((0, 12, "PIX", clientes[3], ("Fardo cerveja lata 350ml c/12", 2), ("Gelo 5kg", 2)),
                CriarVenda((0, 15, "Débito", clientes[0], ("Vodka 1L", 1), ("Energético lata 473ml", 6), ("Copo 700ml c/50", 1)),
                CriarVenda((0, 18, "PIX", null, ("Gin 750ml", 1), ("Água tônica 350ml", 4), ("Gelo 5kg", 1)));

            var entrega = new Comanda
            {
                EmpresaId = empresa.Id, Numero = 1, NomeCliente = clientes[1].Nome, Status = StatusComanda.Aberta,
                Origem = OrigemComanda.Site, Modo = ModoPedido.Entrega, Etapa = EtapaPedido.AguardandoMotoboy,
                Celular = clientes[1].Telefone, Endereco = "Rua das Flores, 123 - Centro (demonstração)",
                Observacao = "Entregar no portão", Entregador = entregador.Nome, EntregadorId = entregador.Id,
                CodigoPublico = Guid.NewGuid().ToString("N")[..32], CodigoEntregador = Guid.NewGuid().ToString("N")[..32],
                DataAbertura = As(0, 19),
            };
            entrega.Itens.Add(new ItemComanda { ProdutoId = P("Cerveja lata 350ml").Id, Quantidade = 12 });
            entrega.Itens.Add(new ItemComanda { ProdutoId = P("Gelo 5kg").Id, Quantidade = 1 });

            var retirada = new Comanda
            {
                EmpresaId = empresa.Id, Numero = 2, NomeCliente = clientes[2].Nome, Status = StatusComanda.Aberta,
                Origem = OrigemComanda.Site, Modo = ModoPedido.Retirar, Etapa = EtapaPedido.Pronto,
                Celular = clientes[2].Telefone, CodigoPublico = Guid.NewGuid().ToString("N")[..32],
                DataAbertura = As(0, 19, 20),
            };
            retirada.Itens.Add(new ItemComanda { ProdutoId = P("Whisky 1L").Id, Quantidade = 1 });
            retirada.Itens.Add(new ItemComanda { ProdutoId = P("Energético lata 473ml").Id, Quantidade = 2 });
            db.Comandas.AddRange(entrega, retirada);

            db.RegistrosAcesso.Add(new RegistroAcesso
            {
                Tipo = TipoAcesso.LojaCadastrada, UsuarioId = dona.Id, Email = dona.Email,
                EmpresaId = empresa.Id, EmpresaNome = NomeDaLoja,
            });

            await db.SaveChangesAsync();
            if (transacao is not null) await transacao.CommitAsync();
            log?.LogInformation("Loja de demonstração {Loja} criada no banco (empresa {Id}).", NomeDaLoja, empresa.Id);
        }
        catch (Exception ex)
        {
            // Demonstração nunca derruba o sistema: se algo falhar, a loja não nasce e o erro fica no log.
            log?.LogError(ex, "Não consegui criar a loja de demonstração {Loja}.", NomeDaLoja);
        }
    }

    private static List<Produto> ProdutosDeExemplo(int empresaId)
    {
        var lista = new (string Nome, string Categoria, decimal Preco, decimal Custo, int Estoque, int Minimo)[]
        {
            ("Cerveja lata 350ml", "Cervejas", 4.50m, 3.10m, 240, 48),
            ("Fardo cerveja lata 350ml c/12", "Cervejas", 49.90m, 37.20m, 30, 6),
            ("Cerveja long neck 330ml", "Cervejas", 6.90m, 4.60m, 120, 24),
            ("Cerveja 600ml retornável", "Cervejas", 9.90m, 6.80m, 60, 12),
            ("Whisky 1L", "Destilados", 89.90m, 62.00m, 18, 4),
            ("Vodka 1L", "Destilados", 39.90m, 27.50m, 24, 6),
            ("Gin 750ml", "Destilados", 54.90m, 38.00m, 16, 4),
            ("Cachaça 965ml", "Destilados", 24.90m, 16.00m, 20, 6),
            ("Energético lata 473ml", "Energéticos", 11.90m, 8.20m, 96, 24),
            ("Gelo 5kg", "Gelo e copos", 14.90m, 8.00m, 40, 10),
            ("Copo 700ml c/50", "Gelo e copos", 19.90m, 12.50m, 25, 6),
            ("Refrigerante 2L", "Refrigerantes", 11.90m, 8.40m, 72, 18),
            ("Água tônica 350ml", "Refrigerantes", 5.90m, 3.80m, 48, 12),
            ("Água mineral 500ml", "Refrigerantes", 3.00m, 1.60m, 120, 24),
            ("Suco 1L", "Refrigerantes", 9.90m, 6.70m, 36, 12),
            ("Vinho tinto 750ml", "Vinhos", 34.90m, 23.00m, 22, 6),
            ("Espumante 750ml", "Vinhos", 44.90m, 31.00m, 12, 4),
            ("Combo whisky + 4 energéticos + gelo", "Combos", 129.90m, 102.80m, 10, 3),
        };
        return lista.Select((p, i) => new Produto
        {
            EmpresaId = empresaId,
            Nome = p.Nome,
            Categoria = p.Categoria,
            Preco = p.Preco,
            Custo = p.Custo,
            Estoque = p.Estoque,
            EstoqueMinimo = p.Minimo,
            Ativo = true,
            CodigoBarras = $"GM{i + 1:000}",
        }).ToList();
    }
}
