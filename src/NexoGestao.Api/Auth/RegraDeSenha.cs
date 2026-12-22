using Microsoft.AspNetCore.Identity;

namespace NexoGestao.Api.Auth;

// Regra de senha (auditoria de segurança, achado M1), no padrão OWASP ASVS 5.0:
//  - pelo menos 10 caracteres e até 128 (frase longa vale, e é a melhor senha);
//  - qualquer tipo de caractere: não obriga maiúscula, número nem símbolo (essas regras levam a senhas como "Senha@123");
//  - recusa senhas muito comuns e senha que contém o próprio e-mail.
// Vale só na hora de criar ou trocar a senha. Quem já tem conta continua entrando com a senha que tem.
//
// Hash: PBKDF2-HMAC-SHA512 do ASP.NET Identity, com 210 mil rodadas (o mínimo que o OWASP indica para SHA-512).
// Argon2id exigiria biblioteca de fora; o PBKDF2 com essas rodadas é aceito pelo OWASP e pelo NIST. Senhas guardadas
// com o número antigo de rodadas são refeitas sozinhas no próximo login certo (o Identity faz isso).
public static class RegraDeSenha
{
    public const int Minimo = 10;
    public const int Maximo = 128;
    public const int RodadasDoHash = 210_000;

    public const string Mensagem = "A senha precisa ter 10 ou mais caracteres. Pode ser uma frase. Evite senhas comuns e não use o seu e-mail.";

    public static void Aplicar(PasswordOptions o)
    {
        o.RequiredLength = Minimo;
        o.RequireDigit = false;
        o.RequireLowercase = false;
        o.RequireUppercase = false;
        o.RequireNonAlphanumeric = false;
        o.RequiredUniqueChars = 4;
    }

    // As mais usadas no Brasil e no mundo com 10 ou mais caracteres (as menores já caem pelo tamanho), e variações.
    private static readonly HashSet<string> Comuns = new(StringComparer.OrdinalIgnoreCase)
    {
        "1234567890", "12345678910", "123456789a", "0123456789", "0987654321", "1111111111", "1234512345",
        "qwertyuiop", "asdfghjkl1", "senha12345", "senha123456", "senha@1234", "senha@12345", "minhasenha", "minhasenha1",
        "password12", "password123", "password1234", "iloveyou12", "brasil1234", "brasil12345", "flamengo123",
        "corinthians", "corinthians1", "palmeiras1", "saopaulo123", "vascodagama", "deusefiel1", "jesuscristo",
        "jesus12345", "abcdef1234", "abc1234567", "a1b2c3d4e5", "nexogestao", "nexogestao1", "nexogestao123",
        "trocar1234", "mudar12345", "admin12345", "administrador", "qwerty1234", "1q2w3e4r5t", "102030405060",
        "aaaaaaaaaa", "abcdefghij", "1234567891", "salao12345", "loja123456",
    };

    // null = senha boa; senão, o motivo (código do Identity).
    public static string? Problema(string? senha, string? email)
    {
        if (string.IsNullOrEmpty(senha) || senha.Length < Minimo)
            return "PasswordTooShort";
        if (senha.Length > Maximo)
            return "PasswordTooLong";
        if (Comuns.Contains(senha.Trim()))
            return "PasswordTooCommon";
        var usuarioDoEmail = email?.Split('@')[0].Trim();
        if (!string.IsNullOrEmpty(usuarioDoEmail) && usuarioDoEmail.Length >= 4 && senha.Contains(usuarioDoEmail, StringComparison.OrdinalIgnoreCase))
            return "PasswordHasEmail";
        return null;
    }
}

// Validador do Identity: roda junto com o padrão (tamanho e caracteres diferentes) no cadastro e na troca de senha.
public class SenhaComumValidator : IPasswordValidator<IdentityUser>
{
    public Task<IdentityResult> ValidateAsync(UserManager<IdentityUser> manager, IdentityUser user, string? password)
    {
        var problema = RegraDeSenha.Problema(password, user.Email ?? user.UserName);
        // Tamanho mínimo e caracteres repetidos ficam com o validador padrão; aqui só o que ele não confere.
        if (problema is null or "PasswordTooShort")
            return Task.FromResult(IdentityResult.Success);
        return Task.FromResult(IdentityResult.Failed(new IdentityError { Code = problema, Description = RegraDeSenha.Mensagem }));
    }
}
