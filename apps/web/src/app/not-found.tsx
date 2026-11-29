import Link from "next/link";

// Usado para qualquer rota inexistente e para chamadas a notFound()
// (ex.: produto ou pedido não encontrado)
export default function NotFound() {
  return (
    <article className="rounded border bg-gray-600 p-6">
      <Link href="/" className="text-sm text-zinc-100 hover:underline">
        ← Voltar para o início
      </Link>
      <h1 className="mt-2 text-2xl font-semibold">Página não encontrada</h1>
      <p className="mt-2 text-zinc-100">
        O conteúdo que você procura não existe ou foi removido.
      </p>
    </article>
  );
}
