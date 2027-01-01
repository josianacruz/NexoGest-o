using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.Data;

public class AppDbContext : IdentityDbContext<IdentityUser>
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options)
    {
    }

    public int? EmpresaAtualId { get; set; }

    public DbSet<Empresa> Empresas => Set<Empresa>();
    public DbSet<MembroEmpresa> MembrosEmpresa => Set<MembroEmpresa>();
    public DbSet<Cliente> Clientes => Set<Cliente>();
    public DbSet<Produto> Produtos => Set<Produto>();
    public DbSet<ItemCombo> ItensCombo => Set<ItemCombo>();
    public DbSet<MovimentacaoEstoque> MovimentacoesEstoque => Set<MovimentacaoEstoque>();
    public DbSet<Inventario> Inventarios => Set<Inventario>();
    public DbSet<ItemInventario> ItensInventario => Set<ItemInventario>();
    public DbSet<Venda> Vendas => Set<Venda>();
    public DbSet<ItemVenda> ItensVenda => Set<ItemVenda>();
    public DbSet<Comanda> Comandas => Set<Comanda>();
    public DbSet<ItemComanda> ItensComanda => Set<ItemComanda>();
    public DbSet<ConfiguracaoPedidoOnline> ConfiguracoesPedidoOnline => Set<ConfiguracaoPedidoOnline>();
    public DbSet<ConfiguracaoPix> ConfiguracoesPix => Set<ConfiguracaoPix>();
    public DbSet<ConfiguracaoFiscal> ConfiguracoesFiscais => Set<ConfiguracaoFiscal>();
    // Tabelas oficiais (iguais para todas as lojas, só leitura pelas lojas): sem EmpresaId e sem filtro de loja.
    public DbSet<NcmOficial> NcmsOficiais => Set<NcmOficial>();
    public DbSet<TabelaNcmVersao> TabelasNcmVersao => Set<TabelaNcmVersao>();
    public DbSet<NotaFiscalVenda> NotasFiscaisVenda => Set<NotaFiscalVenda>();
    public DbSet<Entregador> Entregadores => Set<Entregador>();
    public DbSet<ContaReceber> ContasReceber => Set<ContaReceber>();
    public DbSet<RegistroVendaSemEstoque> RegistrosVendaSemEstoque => Set<RegistroVendaSemEstoque>();
    public DbSet<ModuloEmpresa> ModulosEmpresa => Set<ModuloEmpresa>();
    public DbSet<Servico> Servicos => Set<Servico>();
    public DbSet<Agendamento> Agendamentos => Set<Agendamento>();
    public DbSet<ConfiguracaoAgenda> ConfiguracoesAgenda => Set<ConfiguracaoAgenda>();
    public DbSet<CobrancaAgendamento> CobrancasAgendamento => Set<CobrancaAgendamento>();
    public DbSet<VagaDivulgada> VagasDivulgadas => Set<VagaDivulgada>();
    public DbSet<EsperaAgenda> EsperasAgenda => Set<EsperaAgenda>();
    public DbSet<OfertaDeVaga> OfertasDeVaga => Set<OfertaDeVaga>();
    public DbSet<Notificacao> Notificacoes => Set<Notificacao>();
    public DbSet<ConfiguracaoDiaSemana> ConfiguracoesDiaSemana => Set<ConfiguracaoDiaSemana>();
    public DbSet<Interesse> Interesses => Set<Interesse>();
    public DbSet<Pagamento> Pagamentos => Set<Pagamento>();
    public DbSet<ProdutoAfiliado> ProdutosAfiliados => Set<ProdutoAfiliado>();
    public DbSet<StoryLoja> StoriesLoja => Set<StoryLoja>();
    public DbSet<MidiaLoja> MidiasLoja => Set<MidiaLoja>();
    public DbSet<PromocaoServico> PromocoesServico => Set<PromocaoServico>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<RegistroAcesso> RegistrosAcesso => Set<RegistroAcesso>();
    public DbSet<AvaliacaoServico> AvaliacoesServico => Set<AvaliacaoServico>();
    public DbSet<FotoAvaliacao> FotosAvaliacao => Set<FotoAvaliacao>();
    public DbSet<ContaAtendimento> ContasAtendimento => Set<ContaAtendimento>();
    public DbSet<ItemConta> ItensConta => Set<ItemConta>();
    public DbSet<Caixa> Caixas => Set<Caixa>();
    public DbSet<MovimentoCaixa> MovimentosCaixa => Set<MovimentoCaixa>();
    public DbSet<TipoCasco> TiposCasco => Set<TipoCasco>();
    public DbSet<MovimentoCasco> MovimentosCasco => Set<MovimentoCasco>();
    public DbSet<ContaPagar> ContasPagar => Set<ContaPagar>();
    public DbSet<NotaFornecedorImportada> NotasFornecedorImportadas => Set<NotaFornecedorImportada>();

    // Toda venda e todo dinheiro recebido entram no caixa que estiver aberto, sem cada tela precisar lembrar disso
    // (venda, comanda, conta do salão, atendimento concluído, fiado recebido em Cobranças).
    // E toda saída de estoque (linha nova no kardex) confere na hora se o produto acabou, ficou negativo ou chegou
    // no mínimo, para o aviso no sininho da loja (Produtos/AvisosDeEstoque.cs), sem nenhuma varredura extra.
    public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        var vendas = ChangeTracker.Entries<Venda>().Where(e => e.State == EntityState.Added && e.Entity.CaixaId == null).Select(e => e.Entity).ToList();
        var pagamentos = ChangeTracker.Entries<Pagamento>().Where(e => e.State == EntityState.Added && e.Entity.CaixaId == null).Select(e => e.Entity).ToList();
        var movimentos = ChangeTracker.Entries<MovimentacaoEstoque>().Where(e => e.State == EntityState.Added).Select(e => e.Entity).ToList();
        if (vendas.Count == 0 && pagamentos.Count == 0 && movimentos.Count == 0)
            return base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
        return MarcarCaixaESalvarAsync(vendas, pagamentos, movimentos, acceptAllChangesOnSuccess, cancellationToken);
    }

    private async Task<int> MarcarCaixaESalvarAsync(List<Venda> vendas, List<Pagamento> pagamentos, List<MovimentacaoEstoque> movimentos, bool acceptAllChangesOnSuccess, CancellationToken cancellationToken)
    {
        if (vendas.Count > 0 || pagamentos.Count > 0)
        {
            var empresas = vendas.Select(v => v.EmpresaId).Concat(pagamentos.Select(p => p.EmpresaId)).Distinct().ToList();
            var abertos = await Caixas.IgnoreQueryFilters()
                .Where(c => empresas.Contains(c.EmpresaId) && c.FechadoEm == null)
                .Select(c => new { c.EmpresaId, c.Id })
                .ToListAsync(cancellationToken);
            foreach (var v in vendas)
                v.CaixaId = abertos.FirstOrDefault(c => c.EmpresaId == v.EmpresaId)?.Id;
            foreach (var p in pagamentos)
                p.CaixaId = abertos.FirstOrDefault(c => c.EmpresaId == p.EmpresaId)?.Id;
        }
        if (movimentos.Count > 0)
            await NexoGestao.Api.Produtos.AvisosDeEstoque.AvaliarAsync(this, movimentos, cancellationToken);
        return await base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
    }

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        builder.Entity<Cliente>().HasQueryFilter(c => EmpresaAtualId != null && c.EmpresaId == EmpresaAtualId);
        builder.Entity<Cliente>().Property(c => c.LimiteFiado).HasPrecision(18, 2);
        builder.Entity<Cliente>().Property(c => c.Documento).HasMaxLength(14);
        builder.Entity<Cliente>().HasIndex(c => new { c.EmpresaId, c.Documento });
        builder.Entity<Produto>().HasQueryFilter(p => EmpresaAtualId != null && p.EmpresaId == EmpresaAtualId);
        builder.Entity<Venda>().HasQueryFilter(v => EmpresaAtualId != null && v.EmpresaId == EmpresaAtualId);
        builder.Entity<ContaAtendimento>().HasQueryFilter(c => EmpresaAtualId != null && c.EmpresaId == EmpresaAtualId);
        builder.Entity<ItemConta>().HasQueryFilter(i => EmpresaAtualId != null && i.EmpresaId == EmpresaAtualId);
        builder.Entity<Comanda>().HasQueryFilter(c => EmpresaAtualId != null && c.EmpresaId == EmpresaAtualId);
        // Pedido pelo site: o link do cliente acompanhar procura pelo código (único). Textos com tamanho máximo.
        builder.Entity<Comanda>().HasIndex(c => c.CodigoPublico).IsUnique();
        builder.Entity<Comanda>().Property(c => c.CodigoPublico).HasMaxLength(40);
        builder.Entity<Comanda>().Property(c => c.Celular).HasMaxLength(20);
        builder.Entity<Comanda>().Property(c => c.Mesa).HasMaxLength(10);
        builder.Entity<Comanda>().Property(c => c.Endereco).HasMaxLength(200);
        builder.Entity<Comanda>().Property(c => c.Observacao).HasMaxLength(200);
        builder.Entity<Comanda>().HasIndex(c => c.CodigoEntregador).IsUnique();
        builder.Entity<Comanda>().Property(c => c.CodigoEntregador).HasMaxLength(40);
        builder.Entity<Comanda>().Property(c => c.Entregador).HasMaxLength(60);
        builder.Entity<Comanda>().Property(c => c.UltimaChaveDoPedido).HasMaxLength(40);
        builder.Entity<Comanda>().HasOne(c => c.EntregadorCadastrado).WithMany().HasForeignKey(c => c.EntregadorId).OnDelete(DeleteBehavior.SetNull);
        builder.Entity<Entregador>().HasQueryFilter(e => EmpresaAtualId != null && e.EmpresaId == EmpresaAtualId);
        builder.Entity<Entregador>().HasIndex(e => e.EmpresaId);
        builder.Entity<Entregador>().Property(e => e.Nome).HasMaxLength(60);
        builder.Entity<Entregador>().Property(e => e.Telefone).HasMaxLength(20);
        // Uma configuração por empresa; sem filtro de empresa porque a página pública lê antes de saber se a loja está aberta.
        builder.Entity<ConfiguracaoPedidoOnline>().HasIndex(c => c.EmpresaId).IsUnique();
        builder.Entity<ConfiguracaoPix>().HasIndex(c => c.EmpresaId).IsUnique();
        builder.Entity<ConfiguracaoPix>().Property(c => c.ChavePix).HasMaxLength(80);
        builder.Entity<ConfiguracaoPix>().Property(c => c.NomeRecebedor).HasMaxLength(25);
        builder.Entity<ConfiguracaoPix>().Property(c => c.CidadeRecebedor).HasMaxLength(15);
        builder.Entity<ConfiguracaoPedidoOnline>().Property(c => c.Aviso).HasMaxLength(200);
        builder.Entity<ConfiguracaoPedidoOnline>().Property(c => c.CorCardapio).HasMaxLength(7);
        builder.Entity<ConfiguracaoPedidoOnline>().Property(c => c.PedidoMinimo).HasPrecision(18, 2);
        builder.Entity<ConfiguracaoPedidoOnline>().Property(c => c.TaxaOutrosBairros).HasPrecision(18, 2);
        builder.Entity<ConfiguracaoPedidoOnline>().Property(c => c.TaxasPorBairroJson).HasMaxLength(8000);
        builder.Entity<ConfiguracaoPedidoOnline>().Property(c => c.HorariosJson).HasMaxLength(1000);
        builder.Entity<Comanda>().Property(c => c.Bairro).HasMaxLength(60);
        builder.Entity<Comanda>().Property(c => c.TaxaEntrega).HasPrecision(18, 2);
        builder.Entity<Comanda>().Property(c => c.DescontoFidelidade).HasPrecision(18, 2);
        builder.Entity<ConfiguracaoPedidoOnline>().Property(c => c.FidelidadeDesconto).HasPrecision(18, 2);
        builder.Entity<ConfiguracaoPedidoOnline>().Property(c => c.LinkDaLoja).HasMaxLength(40);
        builder.Entity<ConfiguracaoPedidoOnline>().HasIndex(c => c.LinkDaLoja).IsUnique();
        builder.Entity<ContaReceber>().HasQueryFilter(c => EmpresaAtualId != null && c.EmpresaId == EmpresaAtualId);
        builder.Entity<RegistroVendaSemEstoque>().HasQueryFilter(r => EmpresaAtualId != null && r.EmpresaId == EmpresaAtualId);
        builder.Entity<Servico>().HasQueryFilter(s => EmpresaAtualId != null && s.EmpresaId == EmpresaAtualId);
        builder.Entity<Agendamento>().HasQueryFilter(a => EmpresaAtualId != null && a.EmpresaId == EmpresaAtualId);
        // Agenda do dia e horários livres: filtram por empresa e por faixa de data (e ignoram cancelados).
        builder.Entity<Agendamento>().HasIndex(a => new { a.EmpresaId, a.DataHora, a.Status });
        builder.Entity<Agendamento>().HasIndex(a => a.TokenLembrete).IsUnique();
        builder.Entity<Agendamento>().Property(a => a.TokenLembrete).HasMaxLength(64);
        builder.Entity<ConfiguracaoAgenda>().HasQueryFilter(c => EmpresaAtualId != null && c.EmpresaId == EmpresaAtualId);
        builder.Entity<CobrancaAgendamento>().HasQueryFilter(c => EmpresaAtualId != null && c.EmpresaId == EmpresaAtualId);
        builder.Entity<VagaDivulgada>().HasQueryFilter(v => EmpresaAtualId != null && v.EmpresaId == EmpresaAtualId);
        builder.Entity<VagaDivulgada>().HasIndex(v => v.Token).IsUnique();
        // Lista de espera e a vaga oferecida (uma pessoa por vez): cada loja só vê as suas.
        builder.Entity<EsperaAgenda>().HasQueryFilter(e => EmpresaAtualId != null && e.EmpresaId == EmpresaAtualId);
        builder.Entity<EsperaAgenda>().Property(e => e.ServicoNome).HasMaxLength(EsperaAgenda.MaxServicoNome);
        builder.Entity<EsperaAgenda>().Property(e => e.HoraDe).HasMaxLength(5);
        builder.Entity<EsperaAgenda>().Property(e => e.HoraAte).HasMaxLength(5);
        builder.Entity<EsperaAgenda>().Property(e => e.Valor).HasPrecision(18, 2);
        builder.Entity<EsperaAgenda>().HasIndex(e => new { e.EmpresaId, e.Status, e.DataCriacao });
        builder.Entity<OfertaDeVaga>().HasQueryFilter(o => EmpresaAtualId != null && o.EmpresaId == EmpresaAtualId);
        builder.Entity<OfertaDeVaga>().Property(o => o.Token).HasMaxLength(64);
        builder.Entity<OfertaDeVaga>().HasIndex(o => o.Token).IsUnique();
        builder.Entity<OfertaDeVaga>().HasIndex(o => new { o.EmpresaId, o.Status, o.DataHora });
        builder.Entity<OfertaDeVaga>().HasOne(o => o.Espera).WithMany().HasForeignKey(o => o.EsperaId).OnDelete(DeleteBehavior.Cascade);
        builder.Entity<Notificacao>().HasQueryFilter(n => EmpresaAtualId != null && n.EmpresaId == EmpresaAtualId);
        builder.Entity<Notificacao>().Property(n => n.Tipo).HasMaxLength(20).HasDefaultValue(TiposNotificacao.Agenda);
        builder.Entity<Notificacao>().Property(n => n.Texto).HasMaxLength(Notificacao.MaxTexto);
        builder.Entity<ConfiguracaoDiaSemana>().HasQueryFilter(d => EmpresaAtualId != null && d.EmpresaId == EmpresaAtualId);
        builder.Entity<Interesse>().HasQueryFilter(i => EmpresaAtualId != null && i.EmpresaId == EmpresaAtualId);
        builder.Entity<Pagamento>().HasQueryFilter(p => EmpresaAtualId != null && p.EmpresaId == EmpresaAtualId);
        builder.Entity<Produto>().HasIndex(p => p.LinkStoryToken).IsUnique();
        // Mesmo código de barras não pode estar em dois produtos da mesma empresa (o leitor não saberia qual lançar).
        builder.Entity<Produto>().Property(p => p.CodigoBarras).HasMaxLength(Produto.MaxCodigoBarras);
        builder.Entity<Produto>()
            .HasIndex(p => new { p.EmpresaId, p.CodigoBarras })
            .IsUnique()
            .HasFilter("\"CodigoBarras\" IS NOT NULL");
        // O índice acima só tem produtos COM código: o índice simples por empresa continua para listar todos.
        builder.Entity<Produto>().HasIndex(p => p.EmpresaId);
        // Combo: apagar o combo leva junto a lista de itens; um produto que está dentro de um combo não pode ser apagado.
        builder.Entity<ItemCombo>().HasQueryFilter(i => EmpresaAtualId != null && i.EmpresaId == EmpresaAtualId);
        builder.Entity<ItemCombo>().HasOne(i => i.Combo).WithMany(p => p.ItensCombo).HasForeignKey(i => i.ComboId).OnDelete(DeleteBehavior.Cascade);
        builder.Entity<ItemCombo>().HasOne(i => i.Produto).WithMany().HasForeignKey(i => i.ProdutoId).OnDelete(DeleteBehavior.Restrict);
        builder.Entity<ItemCombo>().HasIndex(i => new { i.ComboId, i.ProdutoId }).IsUnique();
        builder.Entity<Produto>().Property(p => p.UnidadeMedida).HasMaxLength(2).HasDefaultValue(UnidadesMedida.Unidade);
        // Kardex: cada loja só vê o seu (mesmo porteiro das outras tabelas).
        // Cascos e vasilhames: cada loja só vê os seus tipos e o seu caderno de quem levou e devolveu.
        builder.Entity<TipoCasco>().HasQueryFilter(t => EmpresaAtualId != null && t.EmpresaId == EmpresaAtualId);
        builder.Entity<TipoCasco>().HasOne<Empresa>().WithMany().HasForeignKey(t => t.EmpresaId).OnDelete(DeleteBehavior.Cascade);
        builder.Entity<TipoCasco>().Property(t => t.Nome).HasMaxLength(TipoCasco.MaxNome);
        builder.Entity<TipoCasco>().Property(t => t.ValorGarantia).HasPrecision(18, 2);
        builder.Entity<TipoCasco>().HasIndex(t => t.EmpresaId);
        builder.Entity<MovimentoCasco>().HasQueryFilter(m => EmpresaAtualId != null && m.EmpresaId == EmpresaAtualId);
        builder.Entity<MovimentoCasco>().HasOne<Empresa>().WithMany().HasForeignKey(m => m.EmpresaId).OnDelete(DeleteBehavior.Cascade);
        builder.Entity<MovimentoCasco>().HasOne(m => m.TipoCasco).WithMany().HasForeignKey(m => m.TipoCascoId).OnDelete(DeleteBehavior.Restrict);
        builder.Entity<MovimentoCasco>().HasOne(m => m.Cliente).WithMany().HasForeignKey(m => m.ClienteId).OnDelete(DeleteBehavior.Restrict);
        builder.Entity<MovimentoCasco>().Property(m => m.Tipo).HasMaxLength(10);
        builder.Entity<MovimentoCasco>().Property(m => m.FormaGarantia).HasMaxLength(10);
        builder.Entity<MovimentoCasco>().Property(m => m.Garantia).HasPrecision(18, 2);
        builder.Entity<MovimentoCasco>().Property(m => m.Observacao).HasMaxLength(MovimentoCasco.MaxObservacao);
        builder.Entity<MovimentoCasco>().Property(m => m.UsuarioId).HasMaxLength(64);
        builder.Entity<MovimentoCasco>().Property(m => m.ChaveEnvio).HasMaxLength(64);
        builder.Entity<MovimentoCasco>().HasIndex(m => new { m.EmpresaId, m.ClienteId, m.TipoCascoId });
        builder.Entity<MovimentoCasco>().HasIndex(m => new { m.EmpresaId, m.ChaveEnvio }).IsUnique().HasFilter("\"ChaveEnvio\" IS NOT NULL");
        // Contas a pagar: cada loja só vê as suas.
        builder.Entity<ContaPagar>().HasQueryFilter(c => EmpresaAtualId != null && c.EmpresaId == EmpresaAtualId);
        builder.Entity<ContaPagar>().HasOne<Empresa>().WithMany().HasForeignKey(c => c.EmpresaId).OnDelete(DeleteBehavior.Cascade);
        builder.Entity<ContaPagar>().Property(c => c.Descricao).HasMaxLength(ContaPagar.MaxDescricao);
        builder.Entity<ContaPagar>().Property(c => c.Fornecedor).HasMaxLength(ContaPagar.MaxFornecedor);
        builder.Entity<ContaPagar>().Property(c => c.Documento).HasMaxLength(ContaPagar.MaxDocumento);
        builder.Entity<ContaPagar>().Property(c => c.Observacao).HasMaxLength(ContaPagar.MaxObservacao);
        builder.Entity<ContaPagar>().Property(c => c.Categoria).HasMaxLength(20);
        builder.Entity<ContaPagar>().Property(c => c.FormaPagamento).HasMaxLength(20);
        builder.Entity<ContaPagar>().Property(c => c.UsuarioId).HasMaxLength(64);
        builder.Entity<ContaPagar>().Property(c => c.Valor).HasPrecision(18, 2);
        builder.Entity<ContaPagar>().HasIndex(c => new { c.EmpresaId, c.Vencimento });
        // Notas de fornecedor que já entraram pelo XML: a mesma nota não entra duas vezes na mesma loja.
        builder.Entity<NotaFornecedorImportada>().HasQueryFilter(n => EmpresaAtualId != null && n.EmpresaId == EmpresaAtualId);
        builder.Entity<NotaFornecedorImportada>().HasOne<Empresa>().WithMany().HasForeignKey(n => n.EmpresaId).OnDelete(DeleteBehavior.Cascade);
        builder.Entity<NotaFornecedorImportada>().Property(n => n.Chave).HasMaxLength(44);
        builder.Entity<NotaFornecedorImportada>().Property(n => n.Fornecedor).HasMaxLength(120);
        builder.Entity<NotaFornecedorImportada>().Property(n => n.Numero).HasMaxLength(20);
        builder.Entity<NotaFornecedorImportada>().Property(n => n.UsuarioId).HasMaxLength(64);
        builder.Entity<NotaFornecedorImportada>().Property(n => n.ValorTotal).HasPrecision(18, 2);
        builder.Entity<NotaFornecedorImportada>().HasIndex(n => new { n.EmpresaId, n.Chave }).IsUnique();
        builder.Entity<MovimentacaoEstoque>().HasQueryFilter(m => EmpresaAtualId != null && m.EmpresaId == EmpresaAtualId);
        builder.Entity<MovimentacaoEstoque>().HasOne<Empresa>().WithMany().HasForeignKey(m => m.EmpresaId).OnDelete(DeleteBehavior.Cascade);
        builder.Entity<MovimentacaoEstoque>().HasOne(m => m.Produto).WithMany().HasForeignKey(m => m.ProdutoId).OnDelete(DeleteBehavior.Cascade);
        builder.Entity<MovimentacaoEstoque>().HasOne<Produto>().WithMany().HasForeignKey(m => m.ProdutoVendidoId).OnDelete(DeleteBehavior.SetNull);
        builder.Entity<MovimentacaoEstoque>().HasOne(m => m.Venda).WithMany().HasForeignKey(m => m.VendaId).OnDelete(DeleteBehavior.SetNull);
        builder.Entity<MovimentacaoEstoque>().HasIndex(m => new { m.EmpresaId, m.ProdutoId, m.Data });
        builder.Entity<MovimentacaoEstoque>().Property(m => m.Tipo).HasMaxLength(20);
        builder.Entity<MovimentacaoEstoque>().Property(m => m.Unidade).HasMaxLength(2);
        builder.Entity<MovimentacaoEstoque>().Property(m => m.UsuarioId).HasMaxLength(64);
        builder.Entity<MovimentacaoEstoque>().Property(m => m.Motivo).HasMaxLength(MovimentacaoEstoque.MaxMotivo);
        builder.Entity<MovimentacaoEstoque>().Property(m => m.Fornecedor).HasMaxLength(MovimentacaoEstoque.MaxFornecedor);
        builder.Entity<MovimentacaoEstoque>().Property(m => m.NotaFiscal).HasMaxLength(MovimentacaoEstoque.MaxNotaFiscal);
        builder.Entity<MovimentacaoEstoque>().Property(m => m.Destino).HasMaxLength(MovimentacaoEstoque.MaxDestino);
        builder.Entity<MovimentacaoEstoque>().Property(m => m.MotivoTipo).HasMaxLength(20);
        builder.Entity<MovimentacaoEstoque>().Property(m => m.ChaveEnvio).HasMaxLength(64);
        builder.Entity<MovimentacaoEstoque>().HasIndex(m => new { m.EmpresaId, m.ChaveEnvio }).IsUnique().HasFilter("\"ChaveEnvio\" IS NOT NULL");
        builder.Entity<MovimentacaoEstoque>().HasIndex(m => new { m.EmpresaId, m.Tipo, m.Data });
        // Inventário mensal: cada loja só vê os seus; no máximo um aberto por loja (o índice confere no banco).
        builder.Entity<Inventario>().HasQueryFilter(i => EmpresaAtualId != null && i.EmpresaId == EmpresaAtualId);
        builder.Entity<Inventario>().HasOne<Empresa>().WithMany().HasForeignKey(i => i.EmpresaId).OnDelete(DeleteBehavior.Cascade);
        builder.Entity<Inventario>().Property(i => i.Referencia).HasMaxLength(7);
        builder.Entity<Inventario>().Property(i => i.Status).HasConversion<string>().HasMaxLength(20);
        builder.Entity<Inventario>().Property(i => i.AbertoPor).HasMaxLength(64);
        builder.Entity<Inventario>().Property(i => i.ContagemEnviadaPor).HasMaxLength(64);
        builder.Entity<Inventario>().Property(i => i.EnviadoParaAprovacaoPor).HasMaxLength(64);
        builder.Entity<Inventario>().Property(i => i.AprovadoPor).HasMaxLength(64);
        builder.Entity<Inventario>().Property(i => i.CanceladoPor).HasMaxLength(64);
        builder.Entity<Inventario>().HasIndex(i => new { i.EmpresaId, i.AbertoEm });
        builder.Entity<Inventario>().HasIndex(i => i.EmpresaId).IsUnique()
            .HasFilter("\"Status\" IN ('Contagem','Conferencia','AguardandoAprovacao')")
            .HasDatabaseName("IX_Inventarios_UmAbertoPorLoja");
        builder.Entity<ItemInventario>().HasQueryFilter(i => EmpresaAtualId != null && i.EmpresaId == EmpresaAtualId);
        builder.Entity<ItemInventario>().HasOne(i => i.Inventario).WithMany(i => i.Itens).HasForeignKey(i => i.InventarioId).OnDelete(DeleteBehavior.Cascade);
        builder.Entity<ItemInventario>().HasOne(i => i.Produto).WithMany().HasForeignKey(i => i.ProdutoId).OnDelete(DeleteBehavior.Restrict);
        builder.Entity<ItemInventario>().HasIndex(i => new { i.InventarioId, i.ProdutoId }).IsUnique();
        builder.Entity<ItemInventario>().Property(i => i.NomeProduto).HasMaxLength(120);
        builder.Entity<ItemInventario>().Property(i => i.Unidade).HasMaxLength(2);
        builder.Entity<ItemInventario>().Property(i => i.ContadoPor).HasMaxLength(64);
        builder.Entity<ItemInventario>().Property(i => i.Justificativa).HasMaxLength(ItemInventario.MaxJustificativa);
        builder.Entity<ItemInventario>().Ignore(i => i.Diferenca);
        builder.Entity<ProdutoAfiliado>().HasQueryFilter(p => EmpresaAtualId != null && p.EmpresaId == EmpresaAtualId);
        builder.Entity<ProdutoAfiliado>().Property(p => p.Nome).HasMaxLength(200);
        builder.Entity<ProdutoAfiliado>().Property(p => p.Link).HasMaxLength(500);
        builder.Entity<ProdutoAfiliado>().Property(p => p.ProdutoTikTokId).HasMaxLength(30);
        builder.Entity<ProdutoAfiliado>().Property(p => p.ImagemUrl).HasMaxLength(500);
        builder.Entity<ProdutoAfiliado>().Property(p => p.Nicho).HasMaxLength(40);
        builder.Entity<ProdutoAfiliado>().Property(p => p.Caracteristicas).HasMaxLength(2000);
        foreach (var campo in new[] { nameof(ProdutoAfiliado.OQueE), nameof(ProdutoAfiliado.ParaQuem), nameof(ProdutoAfiliado.Problema), nameof(ProdutoAfiliado.Beneficio), nameof(ProdutoAfiliado.Oferta), nameof(ProdutoAfiliado.RoteiroCta) })
            builder.Entity<ProdutoAfiliado>().Property(campo).HasMaxLength(GeradorLimites.Campo);
        builder.Entity<ProdutoAfiliado>().Property(p => p.RoteiroGancho).HasMaxLength(GeradorLimites.Fala);
        builder.Entity<ProdutoAfiliado>().Property(p => p.RoteiroDesenvolvimento).HasMaxLength(GeradorLimites.Fala);
        // O mesmo produto do TikTok (pelo número) nunca duas vezes na mesma empresa; empresas diferentes podem divulgar o mesmo.
        builder.Entity<ProdutoAfiliado>()
            .HasIndex(p => new { p.EmpresaId, p.ProdutoTikTokId })
            .IsUnique()
            .HasFilter("\"ProdutoTikTokId\" IS NOT NULL");
        builder.Entity<ProdutoAfiliado>().HasIndex(p => new { p.EmpresaId, p.Nicho });
        builder.Entity<Empresa>().Property(e => e.WhatsApp).HasMaxLength(20);
        builder.Entity<StoryLoja>().HasQueryFilter(s => EmpresaAtualId != null && s.EmpresaId == EmpresaAtualId);
        builder.Entity<StoryLoja>().Property(s => s.Texto).HasMaxLength(StoryLoja.MaxTexto);
        builder.Entity<StoryLoja>().HasIndex(s => new { s.EmpresaId, s.ExpiraEm });
        builder.Entity<StoryLoja>().HasOne(s => s.Midia).WithMany().HasForeignKey(s => s.MidiaId).OnDelete(DeleteBehavior.SetNull);
        builder.Entity<PromocaoServico>().HasQueryFilter(p => EmpresaAtualId != null && p.EmpresaId == EmpresaAtualId);
        builder.Entity<PromocaoServico>().HasOne(p => p.Servico).WithMany().HasForeignKey(p => p.ServicoId).OnDelete(DeleteBehavior.Cascade);
        builder.Entity<PromocaoServico>().HasIndex(p => new { p.EmpresaId, p.Ativa, p.FimEm });
        builder.Entity<PromocaoServico>().Property(p => p.Titulo).HasMaxLength(PromocaoServico.MaxTitulo);
        builder.Entity<PromocaoServico>().Property(p => p.Descricao).HasMaxLength(PromocaoServico.MaxDescricao);
        builder.Entity<PromocaoServico>().Property(p => p.PrecoPromocional).HasPrecision(18, 2);
        builder.Entity<MidiaLoja>().HasQueryFilter(m => EmpresaAtualId != null && m.EmpresaId == EmpresaAtualId);
        builder.Entity<MidiaLoja>().HasIndex(m => new { m.EmpresaId, m.Hash }).IsUnique();
        builder.Entity<MidiaLoja>().HasIndex(m => new { m.EmpresaId, m.UltimoUsoEm });
        builder.Entity<MidiaLoja>().Property(m => m.Nome).HasMaxLength(80);
        builder.Entity<MidiaLoja>().Property(m => m.ContentType).HasMaxLength(30);
        builder.Entity<MidiaLoja>().Property(m => m.Hash).HasMaxLength(64);
        builder.Entity<Produto>().Property(p => p.AtributosJson).HasMaxLength(4000);
        builder.Entity<RefreshToken>().HasIndex(r => r.TokenHash).IsUnique();
        builder.Entity<RefreshToken>().HasIndex(r => r.UsuarioId);

        // Registro de acessos (só a administradora lê): sem filtro por empresa, textos curtos.
        builder.Entity<RegistroAcesso>().HasIndex(r => r.Data);
        builder.Entity<RegistroAcesso>().Property(r => r.Tipo).HasConversion<string>().HasMaxLength(20);
        builder.Entity<RegistroAcesso>().Property(r => r.UsuarioId).HasMaxLength(64);
        builder.Entity<RegistroAcesso>().Property(r => r.Email).HasMaxLength(256);
        builder.Entity<RegistroAcesso>().Property(r => r.Nome).HasMaxLength(80);
        builder.Entity<RegistroAcesso>().Property(r => r.EmpresaNome).HasMaxLength(120);
        builder.Entity<RegistroAcesso>().Property(r => r.Ip).HasMaxLength(45);
        builder.Entity<RegistroAcesso>().Property(r => r.Aparelho).HasMaxLength(80);
        builder.Entity<RegistroAcesso>().Property(r => r.Cidade).HasMaxLength(80);
        builder.Entity<RegistroAcesso>().Property(r => r.Estado).HasMaxLength(80);
        builder.Entity<RegistroAcesso>().Property(r => r.Pais).HasMaxLength(60);

        // Avaliação por foto: cada empresa só enxerga as suas (o mesmo "porteiro" das outras tabelas).
        builder.Entity<AvaliacaoServico>().HasQueryFilter(a => EmpresaAtualId != null && a.EmpresaId == EmpresaAtualId);
        builder.Entity<AvaliacaoServico>().HasIndex(a => a.Token).IsUnique();
        builder.Entity<AvaliacaoServico>().HasIndex(a => new { a.EmpresaId, a.Status, a.DataCriacao });
        builder.Entity<AvaliacaoServico>().Property(a => a.Token).HasMaxLength(64);
        builder.Entity<AvaliacaoServico>().Property(a => a.ServicoNome).HasMaxLength(200);
        builder.Entity<AvaliacaoServico>().Property(a => a.Comentario).HasMaxLength(AvaliacaoServico.MaxComentario);
        builder.Entity<AvaliacaoServico>().Property(a => a.RespostaDona).HasMaxLength(AvaliacaoServico.MaxResposta);
        builder.Entity<AvaliacaoServico>().Property(a => a.ValorProposto).HasPrecision(18, 2);
        builder.Entity<AvaliacaoServico>().HasOne(a => a.Cliente).WithMany().HasForeignKey(a => a.ClienteId).OnDelete(DeleteBehavior.Cascade);
        builder.Entity<FotoAvaliacao>().HasQueryFilter(f => EmpresaAtualId != null && f.EmpresaId == EmpresaAtualId);
        builder.Entity<FotoAvaliacao>().HasOne(f => f.Avaliacao).WithMany(a => a.Fotos).HasForeignKey(f => f.AvaliacaoId).OnDelete(DeleteBehavior.Cascade);
        builder.Entity<FotoAvaliacao>().Property(f => f.ContentType).HasMaxLength(30);

        // Conta do salão (Fechar conta): uma por horário, ou avulsa para quem chega sem horário.
        builder.Entity<ContaAtendimento>().HasIndex(c => c.AgendamentoId).IsUnique();
        builder.Entity<ContaAtendimento>().HasIndex(c => new { c.EmpresaId, c.DataAbertura });
        builder.Entity<ContaAtendimento>().Property(c => c.Nome).HasMaxLength(120);
        builder.Entity<ContaAtendimento>().Property(c => c.Telefone).HasMaxLength(20);
        builder.Entity<ContaAtendimento>().Property(c => c.FormaPagamento).HasMaxLength(30);
        builder.Entity<ContaAtendimento>().HasOne(c => c.Agendamento).WithMany().HasForeignKey(c => c.AgendamentoId).OnDelete(DeleteBehavior.SetNull);
        builder.Entity<ContaAtendimento>().HasOne(c => c.Cliente).WithMany().HasForeignKey(c => c.ClienteId).OnDelete(DeleteBehavior.SetNull);
        builder.Entity<ContaAtendimento>().HasOne(c => c.Venda).WithMany().HasForeignKey(c => c.VendaId).OnDelete(DeleteBehavior.SetNull);
        builder.Entity<ItemConta>().HasOne(i => i.Conta).WithMany(c => c.Itens).HasForeignKey(i => i.ContaAtendimentoId).OnDelete(DeleteBehavior.Cascade);
        builder.Entity<ItemConta>().HasOne(i => i.Produto).WithMany().HasForeignKey(i => i.ProdutoId).OnDelete(DeleteBehavior.Restrict);
        builder.Entity<ItemConta>().Property(i => i.Nome).HasMaxLength(200);
        builder.Entity<ItemConta>().Property(i => i.PrecoUnitario).HasPrecision(18, 2);
        builder.Entity<Venda>().Property(v => v.ServicoNome).HasMaxLength(200);
        builder.Entity<Venda>().Property(v => v.ValorServico).HasPrecision(18, 2);

        // Nota fiscal preparada e desligada: uma configuração por empresa, um cupom por venda.
        builder.Entity<ConfiguracaoFiscal>().HasIndex(c => c.EmpresaId).IsUnique();
        builder.Entity<ConfiguracaoFiscal>().Property(c => c.Provedor).HasMaxLength(40);
        builder.Entity<ConfiguracaoFiscal>().Property(c => c.Cnpj).HasMaxLength(14);
        builder.Entity<ConfiguracaoFiscal>().Property(c => c.InscricaoEstadual).HasMaxLength(14);
        builder.Entity<ConfiguracaoFiscal>().Property(c => c.RazaoSocial).HasMaxLength(120);
        builder.Entity<ConfiguracaoFiscal>().Property(c => c.RegimeTributario).HasMaxLength(30);
        builder.Entity<ConfiguracaoFiscal>().Property(c => c.CscId).HasMaxLength(20);
        builder.Entity<ConfiguracaoFiscal>().Property(c => c.CertificadoNome).HasMaxLength(80);
        builder.Entity<ConfiguracaoFiscal>().Property(c => c.CstIbsCbsPadrao).HasMaxLength(3);
        builder.Entity<ConfiguracaoFiscal>().Property(c => c.CClassTribPadrao).HasMaxLength(6);
        builder.Entity<ConfiguracaoFiscal>().Property(c => c.CAtivSN).HasMaxLength(2);
        builder.Entity<ConfiguracaoFiscal>().Property(c => c.AliquotaIbsSimples).HasPrecision(7, 4);
        builder.Entity<ConfiguracaoFiscal>().Property(c => c.AliquotaCbsSimples).HasPrecision(7, 4);
        builder.Entity<Produto>().Property(p => p.Cest).HasMaxLength(7);
        builder.Entity<NcmOficial>().HasKey(n => n.Codigo);
        builder.Entity<NcmOficial>().Property(n => n.Codigo).HasMaxLength(8);
        builder.Entity<NcmOficial>().Property(n => n.Descricao).HasMaxLength(1000);
        builder.Entity<NcmOficial>().Property(n => n.DescricaoItem).HasMaxLength(300);
        builder.Entity<TabelaNcmVersao>().Property(t => t.Vigencia).HasMaxLength(60);
        builder.Entity<TabelaNcmVersao>().Property(t => t.Ato).HasMaxLength(120);
        builder.Entity<TabelaNcmVersao>().Property(t => t.UltimoErro).HasMaxLength(300);
        builder.Entity<NotaFiscalVenda>().HasQueryFilter(n => EmpresaAtualId != null && n.EmpresaId == EmpresaAtualId);
        builder.Entity<NotaFiscalVenda>().HasIndex(n => n.EmpresaId);
        builder.Entity<NotaFiscalVenda>().HasIndex(n => n.VendaId).IsUnique();
        builder.Entity<NotaFiscalVenda>().Property(n => n.Numero).HasMaxLength(20);
        builder.Entity<NotaFiscalVenda>().Property(n => n.ChaveAcesso).HasMaxLength(44);
        builder.Entity<NotaFiscalVenda>().Property(n => n.Protocolo).HasMaxLength(30);
        builder.Entity<NotaFiscalVenda>().Property(n => n.UrlDanfe).HasMaxLength(500);
        builder.Entity<NotaFiscalVenda>().Property(n => n.UrlXml).HasMaxLength(500);
        builder.Entity<NotaFiscalVenda>().Property(n => n.Mensagem).HasMaxLength(500);
        builder.Entity<Produto>().Property(p => p.Ncm).HasMaxLength(8);
        builder.Entity<Produto>().Property(p => p.CstIbsCbs).HasMaxLength(3);
        builder.Entity<Produto>().Property(p => p.CClassTrib).HasMaxLength(6);

        // Caixa: só um aberto por empresa; vendas e pagamentos apontam para o caixa em que entraram.
        builder.Entity<Caixa>().HasQueryFilter(c => EmpresaAtualId != null && c.EmpresaId == EmpresaAtualId);
        builder.Entity<Caixa>().HasIndex(c => c.EmpresaId).IsUnique().HasFilter("\"FechadoEm\" IS NULL").HasDatabaseName("IX_Caixas_UmAbertoPorEmpresa");
        builder.Entity<Caixa>().HasIndex(c => new { c.EmpresaId, c.AbertoEm });
        builder.Entity<Caixa>().Property(c => c.ValorAbertura).HasPrecision(18, 2);
        builder.Entity<Caixa>().Property(c => c.ValorContado).HasPrecision(18, 2);
        builder.Entity<Caixa>().Property(c => c.DinheiroEsperado).HasPrecision(18, 2);
        builder.Entity<Caixa>().Property(c => c.AbertoPor).HasMaxLength(256);
        builder.Entity<Caixa>().Property(c => c.FechadoPor).HasMaxLength(256);
        builder.Entity<Caixa>().Property(c => c.ObservacaoAbertura).HasMaxLength(Caixa.MaxObservacao);
        builder.Entity<Caixa>().Property(c => c.ObservacaoFechamento).HasMaxLength(Caixa.MaxObservacao);
        builder.Entity<MovimentoCaixa>().HasQueryFilter(m => EmpresaAtualId != null && m.EmpresaId == EmpresaAtualId);
        builder.Entity<MovimentoCaixa>().HasOne(m => m.Caixa).WithMany(c => c.Movimentos).HasForeignKey(m => m.CaixaId).OnDelete(DeleteBehavior.Cascade);
        builder.Entity<MovimentoCaixa>().Property(m => m.Valor).HasPrecision(18, 2);
        builder.Entity<MovimentoCaixa>().Property(m => m.Descricao).HasMaxLength(MovimentoCaixa.MaxDescricao);
        builder.Entity<MovimentoCaixa>().Property(m => m.Usuario).HasMaxLength(256);
        builder.Entity<Venda>().HasOne<Caixa>().WithMany().HasForeignKey(v => v.CaixaId).OnDelete(DeleteBehavior.SetNull);
        builder.Entity<Pagamento>().HasOne<Caixa>().WithMany().HasForeignKey(p => p.CaixaId).OnDelete(DeleteBehavior.SetNull);
    }
}
