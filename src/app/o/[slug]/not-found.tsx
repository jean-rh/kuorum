import { Logo } from "@/components/logo";

export default function OfertaNoEncontrada() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 py-8">
      <Logo className="h-5 w-auto self-start" />
      <div className="mt-16 rounded-3xl bg-white p-6 text-center">
        <p className="font-titulo text-5xl font-bold text-violeta">404</p>
        <h1 className="mt-3 font-titulo text-2xl font-bold text-tinta">No encontramos esta oferta</h1>
        <p className="mt-2 text-sm leading-relaxed text-tinta/70">
          Puede que el link esté mal escrito o que la oferta todavía no esté publicada. Pídele el link de nuevo a
          quien te lo compartió.
        </p>
      </div>
    </main>
  );
}
