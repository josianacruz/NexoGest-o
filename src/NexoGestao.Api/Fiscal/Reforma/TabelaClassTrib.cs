namespace NexoGestao.Api.Fiscal.Reforma;

// Tabela oficial de CST e cClassTrib do IBS/CBS (Portal da NF-e, "Tabela de Classificação Tributária",
// dfe-portal.svrs.rs.gov.br/DFE/TabelaClassificacaoTributaria, lida em 31/12/2026). É a MESMA para todas as lojas
// (só leitura, não tem dado de nenhuma loja). Os 3 primeiros números do cClassTrib são o CST dele.
// Redução (%): só onde a lei deixa claro (LC 214/2025): cesta básica, hortifrúti e ovos, absorventes = 100%
// (alíquota zero); Anexos VII e VIII = 60%; bares e restaurantes = 40%. Nas outras fica sem número e o cálculo
// não é feito: o contador da loja confere. Quando a Receita mudar a tabela, atualizar este arquivo.
public record ClassTrib(string Codigo, string Nome, decimal? ReducaoIbs = null, decimal? ReducaoCbs = null)
{
    public string Cst => Codigo[..3];
}

public static class TabelaClassTrib
{
    public const string Fonte = "Tabela de Classificação Tributária do IBS/CBS (Portal da NF-e), lida em 31/12/2026";

    public static readonly IReadOnlyDictionary<string, string> Csts = new Dictionary<string, string>
    {
        ["000"] = "Tributação integral",
        ["010"] = "Tributação com alíquotas uniformes",
        ["011"] = "Tributação com alíquotas uniformes reduzidas",
        ["200"] = "Alíquota reduzida",
        ["220"] = "Alíquota fixa",
        ["221"] = "Alíquota fixa proporcional",
        ["222"] = "Redução de base de cálculo",
        ["400"] = "Isenção",
        ["410"] = "Imunidade e não incidência",
        ["510"] = "Diferimento",
        ["515"] = "Diferimento com redução de alíquota",
        ["550"] = "Suspensão",
        ["620"] = "Tributação monofásica",
        ["800"] = "Transferência de crédito",
        ["810"] = "Ajuste de IBS na ZFM",
        ["811"] = "Ajustes",
        ["820"] = "Tributação em documento específico",
        ["830"] = "Exclusão da base de cálculo",
    };

    public static readonly IReadOnlyList<ClassTrib> Todos = new List<ClassTrib>
    {
        new("000001", "Situações tributadas integralmente pelo IBS e CBS.", 0m, 0m),
        new("000002", "Exploração de via"),
        new("000003", "Regime automotivo - projetos incentivados (art. 311)"),
        new("000004", "Regime automotivo - projetos incentivados (art. 312)"),
        new("000005", "Operação com EAC destinado à mistura com gasolina A, mas com saída do biocombustível com destinação diversa"),
        new("000006", "Situações tributadas integralmente pelo IBS e CBS realizadas por autônomo"),
        new("010001", "Operações do FGTS não realizadas pela Caixa Econômica Federal"),
        new("010002", "Operações do serviço financeiro"),
        new("011001", "Planos de assistência funerária."),
        new("011002", "Planos de assistência à saúde"),
        new("011003", "Intermediação de planos de assistência à saúde"),
        new("011004", "Concursos e prognósticos"),
        new("011005", "Planos de assistência à saúde de animais domésticos"),
        new("200001", "Serviços de transporte de bens até as zonas de processamento de exportação e bens exportados a partir das zonas de processamento de exportação"),
        new("200002", "Fornecimento ou importação para produtor rural não contribuinte ou TAC"),
        new("200003", "Vendas de produtos destinados à alimentação humana (Anexo I)", 100m, 100m),
        new("200004", "Fornecimento de dispositivos médicos (Anexo XII)"),
        new("200005", "Fornecimento de dispositivos médicos para órgãos da administração pública e entidades de saúde imunes (Anexo IV)"),
        new("200006", "Situação de emergência de saúde pública reconhecida pelo Poder público"),
        new("200007", "Fornecimento dos dispositivos de acessibilidade próprios para pessoas com deficiência (Anexo XIII)"),
        new("200008", "Fornecimento dos dispositivos de acessibilidade próprios para pessoas com deficiência adquiridos por órgãos da administração pública (Anexo V)"),
        new("200009", "Fornecimento dos medicamentos registrados na Anvisa"),
        new("200010", "Fornecimento dos medicamentos registrados na Anvisa, adquiridos por órgãos da administração pública"),
        new("200011", "Fornecimento das composições para nutrição enteral e parenteral quando adquiridas por órgãos da administração pública (Anexo VI)"),
        new("200012", "Situação de emergência de saúde pública reconhecida pelo Poder público"),
        new("200013", "Fornecimento de tampões higiênicos, absorventes higiênicos internos ou externos", 100m, 100m),
        new("200014", "Fornecimento dos produtos hortícolas, frutas e ovos (Anexo XV)", 100m, 100m),
        new("200015", "Venda de automóveis de passageiros de fabricação nacional adquiridos por motoristas profissionais"),
        new("200016", "Prestação de serviços de pesquisa e desenvolvimento por Instituição Científica, Tecnológica e de Inovação (ICT)"),
        new("200017", "Operações relacionadas ao FGTS"),
        new("200018", "Operações de resseguro e retrocessão"),
        new("200019", "Importador dos serviços financeiros contribuinte"),
        new("200020", "Operação praticada por sociedades cooperativas optantes por regime específico do IBS e CBS"),
        new("200021", "Serviços de transporte público coletivo de passageiros ferroviário e hidroviário"),
        new("200022", "Operação originada fora da ZFM que destine bem material industrializado a contribuinte estabelecido na ZFM"),
        new("200023", "Operação realizada por indústria incentivada que destine bem material intermediário para outra indústria incentivada na ZFM"),
        new("200024", "Operação originada fora das Áreas de Livre Comércio destinadas a contribuinte estabelecido nas Áreas de Livre Comércio"),
        new("200025", "Fornecimento dos serviços de educação relacionados ao Programa Universidade para Todos (Prouni)"),
        new("200026", "Locação de imóveis localizados nas zonas reabilitadas"),
        new("200027", "Operações de locação, cessão onerosa e arrendamento de bens imóveis"),
        new("200028", "Fornecimento dos serviços de educação (Anexo II)"),
        new("200029", "Fornecimento dos serviços de saúde humana (Anexo III)"),
        new("200030", "Venda dos dispositivos médicos (Anexo IV)"),
        new("200031", "Fornecimento dos dispositivos de acessibilidade próprios para pessoas com deficiência (Anexo V)"),
        new("200032", "Fornecimento dos medicamentos registrados na Anvisa ou produzidos por farmácias de manipulação, ressalvados os medicamentos sujeitos à alíquota zero"),
        new("200033", "Fornecimento das composições para nutrição enteral e parenteral (Anexo VI)"),
        new("200034", "Fornecimento dos alimentos destinados ao consumo humano (Anexo VII)", 60m, 60m),
        new("200035", "Fornecimento dos produtos de higiene pessoal e limpeza (Anexo VIII)", 60m, 60m),
        new("200036", "Fornecimento de produtos agropecuários, aquícolas, pesqueiros, florestais e extrativistas vegetais in natura"),
        new("200037", "Fornecimento de serviços ambientais de conservação ou recuperação da vegetação nativa"),
        new("200038", "Fornecimento dos insumos agropecuários e aquícolas (Anexo IX)"),
        new("200039", "Fornecimento dos bens e serviços relacionados com produções nacionais artísticas, culturais, de eventos, jornalísticas e audiovisuais (Anexo X)"),
        new("200040", "Fornecimento de serviços de comunicação institucional à administração pública"),
        new("200041", "Fornecimento de serviço de educação desportiva (art. 141. I)"),
        new("200042", "Fornecimento de serviço de gestão e exploração do desporto (art. 141. II)"),
        new("200043", "Fornecimento à administração pública dos serviços e dos bens relativos à soberania (Anexo XI)"),
        new("200044", "Operações e prestações de serviços de segurança da informação e segurança cibernética desenv por sociedade que tenha sócio brasileiro (Anexo XI)"),
        new("200045", "Operações relacionadas a projetos de reabilitação urbana de zonas históricas e de áreas críticas de recuperação e reconversão urbanística"),
        new("200046", "Operações com bens imóveis"),
        new("200047", "Bares e Restaurantes", 40m, 40m),
        new("200048", "Hotelaria, Parques de Diversão e Parques Temáticos"),
        new("200049", "Transporte coletivo de passageiros rodoviário, ferroviário e hidroviário"),
        new("200050", "Serviços de transporte aéreo regional coletivo de passageiros ou de carga"),
        new("200051", "Agências de Turismo"),
        new("200052", "Prestação de serviços de profissões intelectuais"),
        new("200053", "Fornecimento de medicamentos registrados na Anvisa, quando classificados como soros ou vacinas"),
        new("200054", "Fornecimento de bem material pela cooperativa de produção agropecuária a associado não sujeito ao regime regular do IBS e da CBS"),
        new("200055", "Fornecimento dos serviços com redução de alíquota de 60% realizado por autônomo"),
        new("200056", "Fornecimento dos serviços com redução de alíquota de 30% realizado por autônomo"),
        new("200057", "Venda de automóveis de passageiros de fabricação nacional adquiridos por pessoas com deficiência física, visual ou auditiva"),
        new("200058", "Venda de automóveis de passageiros de fabricação nacional adquiridos por pessoas com deficiência mental severa ou profunda"),
        new("200059", "Venda de automóveis de passageiros de fabricação nacional adquiridos por pessoas com transtorno do espectro autista"),
        new("220001", "Incorporação imobiliária submetida ao regime especial de tributação"),
        new("220002", "Incorporação imobiliária submetida ao regime especial de tributação"),
        new("220003", "Alienação de imóvel decorrente de parcelamento do solo"),
        new("221001", "Locação, cessão onerosa ou arrendamento de bem imóvel com alíquota sobre a receita bruta"),
        new("221002", "Incorporação imobiliária submetida ao regime especial de tributação"),
        new("221003", "Incorporação imobiliária submetida ao regime especial de tributação"),
        new("221004", "Alienação de imóvel decorrente de parcelamento do solo"),
        new("222001", "Transporte internacional de passageiros, caso os trechos de ida e volta sejam vendidos em conjunto"),
        new("400001", "Fornecimento de serviços de transporte público coletivo de passageiros rodoviário e metroviário"),
        new("400002", "Fornecimento de serviços de transporte público coletivo de passageiros rodoviário e metroviário com medição por quilômetro rodado"),
        new("400003", "Bagagens"),
        new("400004", "Remessas internacionais"),
        new("410001", "Fornecimento de bonificações quando constem no documento fiscal e que não dependam de evento posterior"),
        new("410002", "Transferências entre estabelecimentos pertencentes ao mesmo contribuinte"),
        new("410003", "Doações e amostras grátis sem contraprestação em benefício do doador"),
        new("410004", "Exportações de bens e serviços"),
        new("410005", "Fornecimentos realizados pela União, pelos Estados, pelo Distrito Federal e pelos Municípios"),
        new("410006", "Fornecimentos realizados por entidades religiosas e templos de qualquer culto"),
        new("410007", "Fornecimentos realizados por partidos políticos, entidades sindicais e instituições de educação e de assistência social"),
        new("410008", "Fornecimentos de livros, jornais, periódicos e do papel destinado a sua impressão"),
        new("410009", "Fornecimentos de fonogramas e videofonogramas musicais produzidos no Brasil"),
        new("410010", "Fornecimentos de serviço de comunicação nas modalidades de radiodifusão sonora e de sons e imagens de recepção livre e gratuita"),
        new("410011", "Fornecimentos de ouro, quando definido em lei como ativo financeiro ou instrumento cambial"),
        new("410012", "Fornecimento de condomínio edilício não optante pelo regime regular"),
        new("410013", "Exportações de combustíveis"),
        new("410014", "Fornecimento de produtor rural não contribuinte"),
        new("410015", "Fornecimento por transportador autônomo não contribuinte"),
        new("410016", "Fornecimento ou aquisição de resíduos sólidos"),
        new("410017", "Aquisição de bem móvel com crédito presumido sob condição de revenda realizada"),
        new("410018", "Operações relacionadas aos fundos garantidores e executores de políticas públicas"),
        new("410019", "Exclusão da gorjeta na base de cálculo no fornecimento de alimentação"),
        new("410020", "Exclusão do valor de intermediação na base de cálculo no fornecimento de alimentação"),
        new("410021", "Contribuição de que trata o art. 149-A da Constituição Federal"),
        new("410022", "Consolidação da propriedade do bem pelo credor"),
        new("410023", "Alienação de bens móveis ou imóveis que tenham sido objeto de garantia em que o prestador da garantia não seja contribuinte"),
        new("410024", "Consolidação da propriedade do bem pelo grupo de consórcio"),
        new("410025", "Alienação de bem que tenha sido objeto de garantia em que o prestador da garantia não seja contribuinte"),
        new("410026", "Doações e amostras grátis com anulação de crédito"),
        new("410027", "Exportação de serviço ou de bem imaterial"),
        new("410028", "Operações com bens imóveis realizadas por pessoas físicas não consideradas contribuintes"),
        new("410029", "Operações acobertadas somente pelo ICMS"),
        new("410030", "Estorno de crédito por perecimento, deterioração, roubo, furto ou extravio."),
        new("410031", "Fornecimento em período anterior ao início de vigência de incidências de CBS e IBS"),
        new("410032", "Tributos incidentes na operação que não integram a base de cálculo do IBS e da CBS"),
        new("410033", "Operações de Fundos de Investimento Imobiliário (FII) e Fundos de Investimento nas Cadeias Produtivas do Agronegócio (Fiagro)"),
        new("410034", "Operações de fundos de investimento"),
        new("410035", "Fornecimento realizado por nanoempreendedor"),
        new("410036", "Descontos financeiros em nota fatura"),
        new("410037", "Importação de bens materiais sem incidência de IBS e CBS"),
        new("410038", "Incorporação do bem ao ativo imobilizado pelo fabricante"),
        new("410039", "Extração de bem mineral"),
        new("410999", "Operações não onerosas sem previsão de tributação, não especificadas anteriormente"),
        new("510001", "Operações, sujeitas a diferimento, com energia elétrica, relativas à importação, geração, comercialização, distribuição e transmissão"),
        new("510002", "Operações, sujeitas a diferimento, com insumos agropecuários e aquícolas (Anexo IX) - DUIMP"),
        new("515001", "Operações, sujeitas a diferimento, com insumos agropecuários e aquícolas (Anexo IX)"),
        new("550001", "Exportações de bens materiais"),
        new("550002", "Regime de Trânsito"),
        new("550003", "Regimes de Depósito (art. 85)"),
        new("550004", "Regimes de Depósito (art. 87)"),
        new("550005", "Regimes de Depósito (art. 87, Parágrafo único)"),
        new("550006", "Regimes de Permanência Temporária com suspensão total"),
        new("550007", "Regimes de Aperfeiçoamento (Recof)"),
        new("550008", "Importação de bens para o Regime de Repetro-Temporário"),
        new("550009", "GNL-Temporário"),
        new("550010", "Repetro-Permanente"),
        new("550011", "Repetro-Industrialização"),
        new("550012", "Repetro-Nacional"),
        new("550013", "Repetro-Entreposto"),
        new("550014", "Zona de Processamento de Exportação"),
        new("550015", "Regime Tributário para Incentivo à Modernização e à Ampliação da Estrutura Portuária"),
        new("550016", "Regime Especial de Incentivos para o Desenvolvimento da Infraestrutura"),
        new("550017", "Regime Tributário para Incentivo à Atividade Econômica Naval"),
        new("550018", "Desoneração da aquisição de bens de capital"),
        new("550019", "Importação de bem material por indústria incentivada para utilização na ZFM"),
        new("550020", "Áreas de livre comércio"),
        new("550021", "Industrialização destinada a exportações"),
        new("550022", "Regime Especial de Incentivos para a Produção de Hidrogênio de Baixa Emissão de Carbono (Rehidro)"),
        new("550023", "Operações com hidrocarbonetos líquidos derivados de petróleo não combustíveis ou de gás natural, inclusive nafta"),
        new("550024", "Regime Tributário para Incentivo à Atividade Naval - Renaval (Art. 107, II)"),
        new("550025", "Regime Tributário para Incentivo à Atividade Naval - Renaval (Art. 107, III)"),
        new("550026", "Regimes de admissão temporária com suspensão total do pagamento dos tributos (ZFM)"),
        new("550027", "Regimes de Aperfeiçoamento (Drawback)"),
        new("550028", "Regimes de Aperfeiçoamento (Admissão temporária)"),
        new("550029", "Zona de Processamento de Exportação"),
        new("550030", "Regimes de Permanência Temporária para utilização econômica com pagamento proporcional"),
        new("550031", "Regimes de Permanência Temporária de aeronaves, seus componentes e motores, com dispensa de pagamento"),
        new("620001", "Tributação monofásica sobre combustíveis"),
        new("620002", "Tributação monofásica com responsabilidade pela retenção sobre combustíveis"),
        new("620003", "Tributação monofásica com responsabilidade de retenção de tributos por terceiros"),
        new("620004", "Tributação monofásica sobre mistura de EAC com gasolina A em percentual superior ao obrigatório"),
        new("620005", "Tributação monofásica sobre mistura de EAC com gasolina A em percentual inferior ao obrigatório"),
        new("620006", "Tributação monofásica sobre combustíveis cobrada anteriormente"),
        new("620007", "Perecimento, deterioração, roubo, furto ou extravio no regime monofásico"),
        new("800001", "Fusão, cisão ou incorporação"),
        new("800002", "Transferência de crédito do associado, inclusive as cooperativas singulares"),
        new("810001", "Crédito presumido sobre o valor apurado nos fornecimentos a partir da ZFM"),
        new("811001", "Anulação de Crédito por Saídas Imunes/Isentas"),
        new("811002", "Débitos de notas fiscais não processadas na apuração"),
        new("811003", "Desenquadramento do Simples Nacional"),
        new("820001", "Documento com informações de fornecimento de serviços de planos de assistência à saúde elencados no art. 234 da Lei Complementar nº 214, de 2025"),
        new("820002", "Documento com informações de fornecimento de serviços de planos de assistência funerária"),
        new("820003", "Documento com informações de fornecimento de serviços de planos de assistência à saúde de animais domésticos"),
        new("820004", "Documento com informações de prestação de serviços de concursos de prognósticos"),
        new("820005", "Documento com informações de alienação de bens imóveis"),
        new("820006", "Documento com informações de fornecimento de serviços de exploração de via"),
        new("820007", "Documento com informações de fornecimento de serviços financeiros"),
        new("820008", "Documento com informações de fornecimento de serviço continuado, mas com tributação realizada em fatura anterior"),
        new("820009", "Fornecimentos declarados e tributados em outro documento"),
        new("820010", "Contranota para registro da aquisição de bens e serviços de produtor rural contribuinte"),
        new("830001", "Documento com exclusão da BC da CBS e do IBS de energia elétrica fornecida pela distribuidora à UC"),
    };

    private static readonly Dictionary<string, ClassTrib> PorCodigo = Todos.ToDictionary(c => c.Codigo);

    public static ClassTrib? Achar(string? codigo) =>
        codigo is not null && PorCodigo.TryGetValue(codigo, out var c) ? c : null;

    public static string? NomeDoCst(string? cst) => cst is not null && Csts.TryGetValue(cst, out var n) ? n : null;

    /// <summary>cClassTrib existe e começa com o CST (regra da nota).</summary>
    public static bool Combina(string? cst, string? cClassTrib) =>
        cst is not null && cClassTrib is not null && Achar(cClassTrib) is { } c && c.Cst == cst;

    /// <summary>Busca por código ou por palavras do nome, sem acento.</summary>
    public static List<ClassTrib> Buscar(string? texto, int maximo = 30)
    {
        var t = TextoFiscal.Normalizar(texto);
        if (t.Length == 0)
            return Todos.Take(maximo).ToList();
        var digitos = new string(t.Where(char.IsAsciiDigit).ToArray());
        if (digitos.Length >= 3 && digitos.Length == t.Replace(" ", "").Length)
            return Todos.Where(c => c.Codigo.StartsWith(digitos)).Take(maximo).ToList();
        var palavras = TextoFiscal.Palavras(t);
        return Todos
            .Select(c => (c, nota: palavras.Count(p => TextoFiscal.Normalizar(c.Nome + " " + NomeDoCst(c.Cst)).Contains(p))))
            .Where(x => x.nota > 0)
            .OrderByDescending(x => x.nota).ThenBy(x => x.c.Codigo)
            .Take(maximo)
            .Select(x => x.c)
            .ToList();
    }
}
