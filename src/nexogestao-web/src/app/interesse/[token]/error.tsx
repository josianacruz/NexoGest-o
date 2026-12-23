"use client";

// Se a página do link der erro, a cliente vê um aviso com botão para tentar de novo, e não uma tela vazia.
export default function ErroDoLink({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex min-h-dvh w-full flex-col items-center justify-center gap-4 px-6 text-center" style={{ background: "#1f1a2e", color: "#fff" }}>
      <p className="text-lg font-semibold">Não consegui abrir esse produto agora.</p>
      <button type="button" onClick={() => (typeof window !== "undefined" ? window.location.reload() : reset())} className="min-h-12 rounded-2xl bg-white px-6 font-bold text-black">
        Tentar de novo
      </button>
    </main>
  );
}
