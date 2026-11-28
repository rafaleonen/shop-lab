import { apiFetch } from "@/lib/api";
import { formatPrice } from "@/utils/format";
import { PopularProduct } from "@shop/shared";
import Link from "next/link";

export async function PopularProductList() {
  const products = await apiFetch<PopularProduct[]>(
    "/products/popular?limit=5",
  );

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
              data-stock={product.available !== 0}
              className="text-sm data-[stock=false]:text-red-400 data-[stock=true]:text-green-400"
            >
              {product.available > 0
                ? `${product.available} em estoque`
                : "Sem estoque"}
            </p>
            {product.sold !== undefined && (
              <p className="mt-1 text-sm font-medium text-emerald-700">
                {product.sold} vendido{product.sold === 1 ? "" : "s"}
              </p>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}
