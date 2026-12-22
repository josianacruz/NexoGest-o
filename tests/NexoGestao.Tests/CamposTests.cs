using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Clientes;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Produtos;
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// Cada tipo de campo com a sua regra: nome de pessoa só letras, nome de produto sem símbolo estranho,
// telefone com DDD, e-mail no formato, números sem negativo e sem exagero, CPF/CNPJ com dígito certo.
public class CamposTests
{
    [Theory]
    [InlineData("Maria")]
    [InlineData("Ana Paula de Souza")]
    [InlineData("João D'Ávila")]
    [InlineData("Ana-Clara")]
    [InlineData("Josiane S.")]
    [InlineData("  maria   da  silva ")]
    public void Nome_de_pessoa_bom_passa(string nome) => Assert.Null(Campos.NomeDePessoa(nome));

    [Theory]
    [InlineData("")]
    [InlineData("A")]
    [InlineData("Maria123")]
    [InlineData("Maria@")]
    [InlineData("<script>")]
    [InlineData("-Maria")]
    [InlineData("Maria 😀")]
    [InlineData("1234")]
    public void Nome_de_pessoa_com_numero_ou_simbolo_e_recusado(string nome) => Assert.NotNull(Campos.NomeDePessoa(nome));

    [Fact]
    public void Nome_de_pessoa_muito_longo_e_recusado() => Assert.NotNull(Campos.NomeDePessoa(new string('a', 81)));

    [Theory]
    [InlineData("Coca-Cola 2 L")]
    [InlineData("X-Burguer (duplo)")]
    [InlineData("Kit 3/4 + brinde")]
    [InlineData("Camiseta nº 12, azul")]
    [InlineData("50% off!")]
    [InlineData("Água 500ml")]
    [InlineData("Café ☕")]
    public void Nome_de_produto_bom_passa(string nome) => Assert.Null(Campos.NomeDeItem(nome, "o nome", 120));

    [Theory]
    [InlineData("<b>Brinco</b>")]
    [InlineData("Brinco {teste}")]
    [InlineData("Brinco; DROP")]
    [InlineData("Brinco ~^~")]
    [InlineData("Nome | frase")]
    public void Nome_de_produto_com_simbolo_estranho_e_recusado(string nome) => Assert.NotNull(Campos.NomeDeItem(nome, "o nome", 120));

    [Fact]
    public void Barra_so_vale_no_nome_da_loja() => Assert.Null(Campos.NomeDeItem("Lojinha da Jô | Presente ideal!!!", "o nome", 200, barra: true));

    [Theory]
    [InlineData(null, true)]
    [InlineData("", true)]
    [InlineData("(16) 99999-8888", true)]
    [InlineData("16 3333-4444", true)]
    [InlineData("99999-8888", false)]
    [InlineData("abc", false)]
    [InlineData("16 9999a-8888", false)]
    public void Telefone(string? tel, bool ok) => Assert.Equal(ok, Campos.TelefoneOpcional(tel) is null);

    [Theory]
    [InlineData(null, true)]
    [InlineData("ana@gmail.com", true)]
    [InlineData("ana@", false)]
    [InlineData("ana gmail.com", false)]
    [InlineData("ana@gmail", false)]
    public void Email(string? email, bool ok) => Assert.Equal(ok, Campos.EmailOpcional(email) is null);

    [Fact]
    public void Numeros_sem_negativo_e_sem_exagero()
    {
        Assert.Null(Campos.Valor(19.90m, "o preço"));
        Assert.NotNull(Campos.Valor(-1, "o preço"));
        Assert.NotNull(Campos.Valor(5_000_000, "o preço"));
        Assert.Null(Campos.Quantidade(0, "o estoque"));
        Assert.NotNull(Campos.Quantidade(0, "a quantidade", podeZero: false));
        Assert.NotNull(Campos.Quantidade(-3, "o estoque"));
        Assert.NotNull(Campos.Quantidade(5_000_000, "o estoque"));
    }

    [Theory]
    [InlineData("529.982.247-25", true)]
    [InlineData("52998224725", true)]
    [InlineData("529.982.247-24", false)]
    [InlineData("111.111.111-11", false)]
    [InlineData("123", false)]
    public void Cpf(string cpf, bool ok) => Assert.Equal(ok, Campos.CpfValido(cpf));

    [Theory]
    [InlineData("11.222.333/0001-81", true)]
    [InlineData("11.222.333/0001-80", false)]
    [InlineData("00.000.000/0000-00", false)]
    public void Cnpj(string cnpj, bool ok) => Assert.Equal(ok, Campos.CnpjValido(cnpj));

    [Theory]
    [InlineData(null, true)]
    [InlineData("", true)]
    [InlineData("529.982.247-25", true)]
    [InlineData("11.222.333/0001-81", true)]
    [InlineData("529.982.247-24", false)]
    [InlineData("5299822472", false)]
    [InlineData("529a982b247", false)]
    public void Documento(string? documento, bool ok) => Assert.Equal(ok, Campos.DocumentoOpcional(documento) is null);

    [Fact]
    public async Task Cliente_com_CPF_errado_ou_repetido_e_recusado_e_editar_sem_mandar_CPF_guarda_o_que_ja_tinha()
    {
        var db = await Banco();
        var c = new ClientesController(db) { ControllerContext = Dona() };
        Assert.IsType<BadRequestObjectResult>(await c.Criar(1, new CriarClienteRequest("Maria", null, null, null, "529.982.247-24")));

        var ok = Assert.IsType<OkObjectResult>(await c.Criar(1, new CriarClienteRequest("Maria", null, null, null, "529.982.247-25")));
        var maria = await db.Clientes.SingleAsync(x => x.Nome == "Maria");
        Assert.Equal("52998224725", maria.Documento);

        // Mesmo CPF em outra cliente da loja: avisa de quem é.
        var repetido = Assert.IsType<ConflictObjectResult>(await c.Criar(1, new CriarClienteRequest("Joana", null, null, null, "52998224725")));
        Assert.Contains("Maria", System.Text.Json.JsonSerializer.Serialize(repetido.Value, new System.Text.Json.JsonSerializerOptions { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }));
        var joana = Assert.IsType<OkObjectResult>(await c.Criar(1, new CriarClienteRequest("Joana", null, null)));
        var idJoana = (await db.Clientes.SingleAsync(x => x.Nome == "Joana")).Id;
        Assert.IsType<ConflictObjectResult>(await c.Atualizar(1, idJoana, new AtualizarClienteRequest("Joana", null, null, null, "529.982.247-25")));

        // Formulário antigo (sem o campo) não apaga o CPF; mandar vazio apaga.
        Assert.IsType<OkObjectResult>(await c.Atualizar(1, maria.Id, new AtualizarClienteRequest("Maria Silva", null, null)));
        Assert.Equal("52998224725", (await db.Clientes.FindAsync(maria.Id))!.Documento);
        Assert.IsType<OkObjectResult>(await c.Atualizar(1, maria.Id, new AtualizarClienteRequest("Maria Silva", null, null, null, "")));
        Assert.Null((await db.Clientes.FindAsync(maria.Id))!.Documento);

        // Agora o CPF está livre para a Joana; CNPJ também vale.
        Assert.IsType<OkObjectResult>(await c.Atualizar(1, idJoana, new AtualizarClienteRequest("Joana", null, null, null, "52998224725")));
        Assert.IsType<OkObjectResult>(await c.Atualizar(1, maria.Id, new AtualizarClienteRequest("Maria Silva", null, null, null, "11.222.333/0001-81")));
    }

    private static ControllerContext Dona() => new()
    {
        HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, "dona") }, "teste")) },
    };

    private static async Task<AppDbContext> Banco()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Empresas.Add(new Empresa { Id = 1, Nome = "Loja" });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono });
        foreach (var m in new[] { Modulo.Clientes, Modulo.Produtos })
            db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = 1, Modulo = m, Habilitado = true });
        await db.SaveChangesAsync();
        return db;
    }

    [Fact]
    public async Task Cliente_novo_com_numero_no_nome_ou_telefone_sem_DDD_e_recusado_mas_cadastro_antigo_continua_editavel()
    {
        var db = await Banco();
        var c = new ClientesController(db) { ControllerContext = Dona() };
        Assert.IsType<BadRequestObjectResult>(await c.Criar(1, new CriarClienteRequest("Maria 2", "16 99999-8888", null)));
        Assert.IsType<BadRequestObjectResult>(await c.Criar(1, new CriarClienteRequest("Maria", "99999-8888", null)));
        Assert.IsType<BadRequestObjectResult>(await c.Criar(1, new CriarClienteRequest("Maria", null, "maria@")));
        Assert.IsType<OkObjectResult>(await c.Criar(1, new CriarClienteRequest("Maria", "16 99999-8888", "maria@gmail.com")));

        // Antigo: nome com número e telefone sem DDD. Mudar só o aniversário não trava.
        var antigo = new Cliente { EmpresaId = 1, Nome = "Ana 2", Telefone = "9999-1111" };
        db.Clientes.Add(antigo);
        await db.SaveChangesAsync();
        Assert.IsType<OkObjectResult>(await c.Atualizar(1, antigo.Id, new AtualizarClienteRequest("Ana 2", "9999-1111", null, "10/05")));
        Assert.IsType<BadRequestObjectResult>(await c.Atualizar(1, antigo.Id, new AtualizarClienteRequest("Ana 3", "9999-1111", null)));
    }

    [Fact]
    public async Task Produto_com_simbolo_estranho_ou_numero_absurdo_e_recusado()
    {
        var db = await Banco();
        var p = new ProdutosController(db) { ControllerContext = Dona() };
        Assert.IsType<BadRequestObjectResult>(await p.Criar(1, new CriarProdutoRequest("<b>Brinco</b>", null, 10, 1, 1, 0)));
        Assert.IsType<BadRequestObjectResult>(await p.Criar(1, new CriarProdutoRequest("Brinco", "cat{x}", 10, 1, 1, 0)));
        Assert.IsType<BadRequestObjectResult>(await p.Criar(1, new CriarProdutoRequest("Brinco", null, 9_999_999, 1, 1, 0)));
        Assert.IsType<BadRequestObjectResult>(await p.Criar(1, new CriarProdutoRequest("Brinco", null, 10, 1, 9_999_999, 0)));
        Assert.IsType<OkObjectResult>(await p.Criar(1, new CriarProdutoRequest("Brinco  dourado (par)", "Bijuteria", 10, 1, 1, 0)));
        Assert.Equal("Brinco dourado (par)", (await db.Produtos.IgnoreQueryFilters().SingleAsync()).Nome);
    }
}
