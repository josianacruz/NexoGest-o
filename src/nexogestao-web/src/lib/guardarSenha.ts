// "Salvar senha?" do celular e do navegador. O NexoGestão nunca guarda a senha: quem guarda (e protege) é o
// próprio aparelho (Chaves do iCloud no iPhone, Gerenciador de senhas do Google no Android e no Chrome).
//
// - Chrome e Android: o pedido abaixo faz o aviso aparecer na hora, logo depois de a senha dar certo.
// - iPhone (Safari e app da tela de início): o Safari não tem esse pedido. Ele oferece salvar sozinho quando vê o
//   formulário de entrar sumir depois do envio, desde que o campo seja do tipo senha e tenha autocomplete certo.

type JanelaComCredenciais = {
  PasswordCredential?: new (dados: { id: string; password: string; name?: string }) => unknown;
  navigator?: { credentials?: { store?: (credencial: unknown) => Promise<unknown> } };
};

/** Pede ao aparelho para oferecer guardar o e-mail e a senha. Devolve true se o pedido foi feito. Nunca dá erro. */
export async function pedirParaGuardarSenha(email: string, senha: string, janela: unknown = globalThis): Promise<boolean> {
  const id = email.trim();
  if (!id || !senha) return false;
  try {
    const w = janela as JanelaComCredenciais;
    const guardar = w.navigator?.credentials?.store;
    if (!w.PasswordCredential || typeof guardar !== "function") return false;
    await guardar.call(w.navigator!.credentials, new w.PasswordCredential({ id, password: senha, name: id }));
    return true;
  } catch {
    return false; // a pessoa recusou, ou o navegador não deixa: o login segue normal
  }
}
