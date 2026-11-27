import { ProductDetails } from "@/components/products/product-details";
import Link from "next/link";
import { Suspense } from "react";

export default function ProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  // sem await aqui: o shell (card + link "Voltar") é prerenderizado
  return (
    <article className="rounded border bg-gray-600 p-6">
      <Link href="/" className="text-sm text-zinc-100 hover:underline">
        ← Voltar
      </Link>
      <Suspense fallback={<p className="mt-2">Carregando produto...</p>}>
        <ProductDetails params={params} searchParams={searchParams} />
      </Suspense>
    </article>
  );
}
