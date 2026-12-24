"use client";

// Setinha de voltar das páginas dos clientes da loja: sempre no alto, à esquerda, com alvo de toque grande.
export default function SetaVoltar({ texto = "Voltar", aoVoltar }: { texto?: string; aoVoltar: () => void }) {
  return (
    <button
      type="button"
      onClick={aoVoltar}
      className="-ml-2 mb-2 inline-flex min-h-12 items-center gap-2 rounded-full px-3 text-base font-semibold text-[#2F3036] transition active:scale-[0.98] hover:bg-[#F7DDE0]/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8A6A2F]"
    >
      <span aria-hidden="true" className="text-xl leading-none">
        ←
      </span>
      {texto}
    </button>
  );
}
