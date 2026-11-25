import Link from "next/link";
import { notFound } from "next/navigation";
import type { Product } from "@shop/shared";
import { apiFetch, ApiError } from "@/lib/api";
import { formatPrice } from "@/utils/format";
import { Suspense } from "react";

export default function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  // sem await aqui: o shell (card + link "Voltar") é prerenderizado
  return (
    <article className="rounded border bg-gray-600 p-6">
      <Link href="/" className="text-sm text-zinc-100 hover:underline">
        ← Voltar
      </Link>
      <Suspense fallback={<p className="mt-2">Carregando produto...</p>}>
        <ProductDetails params={params} />
      </Suspense>
    </article>
  );
}

async function ProductDetails({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let product: Product;
  try {
    product = await apiFetch<Product>(`/products/${id}`);
  } catch (error) {
    // 404 (não existe) e 400 (id inválido, ex.: /products/abc) viram a página 404 do Next
    if (
      error instanceof ApiError &&
      (error.status === 404 || error.status === 400)
    )
      notFound();
    throw error;
  }

  return (
    <>
      <h1 className="mt-2 text-2xl font-semibold">{product.name}</h1>
      <p className="mt-2 text-zinc-100">
        {product.description || "Sem descrição."}
      </p>
      <p className="mt-4 text-xl">{formatPrice(product.priceCents)}</p>
      <p
        data-stock={product.stock !== 0}
        className="text-sm data-[stock=false]:text-red-400 data-[stock=true]:text-blue-400"
      >
        {product.stock > 0 ? `${product.stock} em estoque` : "Sem estoque"}
      </p>
    </>
  );
}
