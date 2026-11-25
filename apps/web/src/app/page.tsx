import { apiFetch } from "@/lib/api";
import { formatPrice } from "@/utils/format";
import { Product } from "@shop/shared";
import Link from "next/link";
import { Suspense } from "react";

export default function Home() {
  return (
    <section>
      <h1 className="mb-4 text-2xl font-semibold">Produtos</h1>
      <Suspense fallback={<p>Carregando produtos...</p>}>
        <ProductList />
      </Suspense>
    </section>
  );
}

async function ProductList() {
  const products = await apiFetch<Product[]>("/products");

  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {products.map((product) => (
        <li key={product.id}>
          <Link
            href={`/products/${product.id}`}
            className="block rounded border bg-gray-600 p-4 hover:shadow"
          >
            <h2 className="font-medium text-2xl">{product.name}</h2>
            <p className="text-zinc-100">{formatPrice(product.priceCents)}</p>
            <p
              data-stock={product.stock !== 0}
              className="text-sm data-[stock=false]:text-red-400 data-[stock=true]:text-blue-400"
            >
              {product.stock > 0
                ? `${product.stock} em estoque`
                : "Sem estoque"}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
