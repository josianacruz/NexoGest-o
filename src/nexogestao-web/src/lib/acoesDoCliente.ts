// Botões do cartão de cliente na tela inicial. "Agendar" é coisa de quem tem Agenda (salão, serviços): loja de
// revenda e varejo não têm onde marcar horário, então o botão nem aparece. Vale também para a administradora em
// "Ver como a cliente", porque os módulos que chegam aqui já são os da loja.
export interface AcoesDoCliente {
  agendar: boolean;
  whatsapp: boolean;
  textoSalvar: string; // botão do cadastro rápido
}

export function acoesDoCliente(modulos: readonly string[], temWhatsApp: boolean): AcoesDoCliente {
  const agendar = modulos.includes("Agenda");
  return { agendar, whatsapp: temWhatsApp, textoSalvar: agendar ? "Salvar e agendar" : "Salvar cliente" };
}
