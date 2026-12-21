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
    public DbSet<Venda> Vendas => Set<Venda>();
    public DbSet<ItemVenda> ItensVenda => Set<ItemVenda>();
    public DbSet<Comanda> Comandas => Set<Comanda>();
    public DbSet<ItemComanda> ItensComanda => Set<ItemComanda>();
    public DbSet<ConfiguracaoPedidoOnline> ConfiguracoesPedidoOnline => Set<ConfiguracaoPedidoOnline>();
    public DbSet<ContaReceber> ContasReceber => Set<ContaReceber>();
    public DbSet<RegistroVendaSemEstoque> RegistrosVendaSemEstoque => Set<RegistroVendaSemEstoque>();
    public DbSet<ModuloEmpresa> ModulosEmpresa => Set<ModuloEmpresa>();
    public DbSet<Servico> Servicos => Set<Servico>();
    public DbSet<Agendamento> Agendamentos => Set<Agendamento>();
    public DbSet<ConfiguracaoAgenda> ConfiguracoesAgenda => Set<ConfiguracaoAgenda>();
    public DbSet<CobrancaAgendamento> CobrancasAgendamento => Set<CobrancaAgendamento>();
    public DbSet<VagaDivulgada> VagasDivulgadas => Set<VagaDivulgada>();
    public DbSet<Notificacao> Notificacoes => Set<Notificacao>();
    public DbSet<ConfiguracaoDiaSemana> ConfiguracoesDiaSemana => Set<ConfiguracaoDiaSemana>();
    public DbSet<Interesse> Interesses => Set<Interesse>();
    public DbSet<Pagamento> Pagamentos => Set<Pagamento>();
    public DbSet<ProdutoAfiliado> ProdutosAfiliados => Set<ProdutoAfiliado>();
    public DbSet<ConfiguracaoAfiliados> ConfiguracoesAfiliados => Set<ConfiguracaoAfiliados>();
    public DbSet<ConteudoAfiliado> ConteudosAfiliados => Set<ConteudoAfiliado>();
    public DbSet<VideoAfiliado> VideosAfiliados => Set<VideoAfiliado>();
    public DbSet<WorkerCredencial> WorkerCredenciais => Set<WorkerCredencial>();
    public DbSet<RadarConsulta> RadarConsultas => Set<RadarConsulta>();
    public DbSet<RadarExecucao> RadarExecucoes => Set<RadarExecucao>();
    public DbSet<ProdutoAfiliadoSnapshot> ProdutoAfiliadoSnapshots => Set<ProdutoAfiliadoSnapshot>();
    public DbSet<StoryLoja> StoriesLoja => Set<StoryLoja>();
    public DbSet<MidiaLoja> MidiasLoja => Set<MidiaLoja>();
    public DbSet<PromocaoServico> PromocoesServico => Set<PromocaoServico>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<AvaliacaoServico> AvaliacoesServico => Set<AvaliacaoServico>();
    public DbSet<FotoAvaliacao> FotosAvaliacao => Set<FotoAvaliacao>();
    public DbSet<ContaAtendimento> ContasAtendimento => Set<ContaAtendimento>();
    public DbSet<ItemConta> ItensConta => Set<ItemConta>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        builder.Entity<Cliente>().HasQueryFilter(c => EmpresaAtualId != null && c.EmpresaId == EmpresaAtualId);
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
        // Uma configuração por empresa; sem filtro de empresa porque a página pública lê antes de saber se a loja está aberta.
        builder.Entity<ConfiguracaoPedidoOnline>().HasIndex(c => c.EmpresaId).IsUnique();
        builder.Entity<ConfiguracaoPedidoOnline>().Ignore(c => c.TemPix);
        builder.Entity<ConfiguracaoPedidoOnline>().Property(c => c.ChavePix).HasMaxLength(80);
        builder.Entity<ConfiguracaoPedidoOnline>().Property(c => c.NomeRecebedor).HasMaxLength(25);
        builder.Entity<ConfiguracaoPedidoOnline>().Property(c => c.CidadeRecebedor).HasMaxLength(15);
        builder.Entity<ConfiguracaoPedidoOnline>().Property(c => c.Aviso).HasMaxLength(200);
        builder.Entity<ContaReceber>().HasQueryFilter(c => EmpresaAtualId != null && c.EmpresaId == EmpresaAtualId);
        builder.Entity<RegistroVendaSemEstoque>().HasQueryFilter(r => EmpresaAtualId != null && r.EmpresaId == EmpresaAtualId);
        builder.Entity<Servico>().HasQueryFilter(s => EmpresaAtualId != null && s.EmpresaId == EmpresaAtualId);
        builder.Entity<Agendamento>().HasQueryFilter(a => EmpresaAtualId != null && a.EmpresaId == EmpresaAtualId);
        // Agenda do dia e horários livres: filtram por empresa e por faixa de data (e ignoram cancelados).
        builder.Entity<Agendamento>().HasIndex(a => new { a.EmpresaId, a.DataHora, a.Status });
        builder.Entity<ConfiguracaoAgenda>().HasQueryFilter(c => EmpresaAtualId != null && c.EmpresaId == EmpresaAtualId);
        builder.Entity<CobrancaAgendamento>().HasQueryFilter(c => EmpresaAtualId != null && c.EmpresaId == EmpresaAtualId);
        builder.Entity<VagaDivulgada>().HasQueryFilter(v => EmpresaAtualId != null && v.EmpresaId == EmpresaAtualId);
        builder.Entity<VagaDivulgada>().HasIndex(v => v.Token).IsUnique();
        builder.Entity<Notificacao>().HasQueryFilter(n => EmpresaAtualId != null && n.EmpresaId == EmpresaAtualId);
        builder.Entity<ConfiguracaoDiaSemana>().HasQueryFilter(d => EmpresaAtualId != null && d.EmpresaId == EmpresaAtualId);
        builder.Entity<Interesse>().HasQueryFilter(i => EmpresaAtualId != null && i.EmpresaId == EmpresaAtualId);
        builder.Entity<Pagamento>().HasQueryFilter(p => EmpresaAtualId != null && p.EmpresaId == EmpresaAtualId);
        builder.Entity<Produto>().HasIndex(p => p.LinkStoryToken).IsUnique();
        builder.Entity<ProdutoAfiliado>().HasQueryFilter(p => EmpresaAtualId != null && p.EmpresaId == EmpresaAtualId);
        // Mesmo link não pode ser cadastrado duas vezes na mesma empresa (evita
        // duplicação do item 1 dos requisitos); empresas diferentes podem
        // divulgar o mesmo produto sem conflito.
        builder.Entity<ProdutoAfiliado>().HasIndex(p => new { p.EmpresaId, p.LinkOriginal }).IsUnique();
        // Mesmo anúncio (loja+item) nunca duas vezes na mesma empresa, mesmo que o link venha em formatos diferentes.
        builder.Entity<ProdutoAfiliado>()
            .HasIndex(p => new { p.EmpresaId, p.ShopId, p.ItemId })
            .IsUnique()
            .HasFilter("\"ItemId\" IS NOT NULL");
        builder.Entity<ConfiguracaoAfiliados>().HasQueryFilter(c => EmpresaAtualId != null && c.EmpresaId == EmpresaAtualId);
        builder.Entity<ConfiguracaoAfiliados>().HasIndex(c => c.EmpresaId).IsUnique();
        builder.Entity<ConteudoAfiliado>().HasQueryFilter(c => EmpresaAtualId != null && c.EmpresaId == EmpresaAtualId);
        builder.Entity<ConteudoAfiliado>().HasIndex(c => c.ProdutoAfiliadoId).IsUnique();
        builder.Entity<VideoAfiliado>().HasQueryFilter(v => EmpresaAtualId != null && v.EmpresaId == EmpresaAtualId);
        builder.Entity<VideoAfiliado>().HasIndex(v => new { v.EmpresaId, v.Status });
        // Filtro por empresa nas telas; a autenticação do worker (pelo token) usa IgnoreQueryFilters só para achar a credencial.
        builder.Entity<WorkerCredencial>().HasQueryFilter(c => EmpresaAtualId != null && c.EmpresaId == EmpresaAtualId);
        builder.Entity<WorkerCredencial>().HasIndex(c => c.TokenHash).IsUnique();
        builder.Entity<RadarConsulta>().HasQueryFilter(c => EmpresaAtualId != null && c.EmpresaId == EmpresaAtualId);
        builder.Entity<RadarExecucao>().HasQueryFilter(e => EmpresaAtualId != null && e.EmpresaId == EmpresaAtualId);
        builder.Entity<RadarExecucao>().HasIndex(e => new { e.EmpresaId, e.Inicio });
        builder.Entity<ProdutoAfiliadoSnapshot>().HasQueryFilter(x => EmpresaAtualId != null && x.EmpresaId == EmpresaAtualId);
        builder.Entity<ProdutoAfiliadoSnapshot>().HasIndex(x => new { x.ProdutoAfiliadoId, x.DataConsulta });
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
    }
}
