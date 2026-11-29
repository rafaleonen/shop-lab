import { notFound } from "next/navigation";
import { TEST_CARD_LABELS, TEST_CARDS, type Product } from "@shop/shared";
import { apiFetch, ApiError } from "@/lib/api";
import { formatPrice } from "@/utils/format";
import { cookies } from "next/headers";
import { io } from "next/cache";
import { buyProduct } from "@/store/actions/product";
import { addToCart } from "@/store/actions/cart";

export async function ProductDetails({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const { error } = await searchParams;
  const hasUser = Boolean((await cookies()).get("userId")?.value);

  let product: Product;
  try {
    product = await apiFetch<Product>(`/products/${id}`);
  } catch (error) {
    console.log(error);
    // 404 (não existe) e 400 (id inválido, ex.: /products/abc) viram a página 404 do Next
    if (
      error instanceof ApiError &&
      (error.status === 404 || error.status === 400 || error.status === 422)
    ) {
      notFound();
    }
    throw error;
  }

  // a chave precisa ser nova a cada request: io() exclui o que vem depois
  // do prerender (build/prefetch), onde um valor aleatório seria "congelado"
  await io();
  const idempotencyKey = crypto.randomUUID();

  return (
    <>
      <h1 className="mt-2 text-2xl font-semibold">{product.name}</h1>
      <p className="mt-2 text-zinc-100">
        {product.description || "Sem descrição."}
      </p>
      <p className="mt-4 text-xl">{formatPrice(product.priceCents)}</p>
      <p
        data-stock={product.available !== 0}
        className="text-sm data-[stock=false]:text-red-400 data-[stock=true]:text-green-400"
      >
        {product.available > 0
          ? `${product.available} em estoque`
          : "Sem estoque"}
      </p>
      {error && (
        <p className="mt-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="h-px w-[97%] bg-white mx-auto my-6" />
      {!hasUser ? (
        <p className="text-sm text-zinc-500">
          Escolha um usuário no topo para comprar.
        </p>
      ) : (
        // .bind fixa o productId como 1º argumento da Server Action
        <form
          action={buyProduct.bind(null, product.id)}
          className="flex gap-4 flex-col px-4"
        >
          <input type="hidden" name="idempotencyKey" value={idempotencyKey} />

          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 w-min">
              Quantidade:
              <input
                type="number"
                name="quantity"
                defaultValue={1}
                min={1}
                max={99}
                className="w-20 rounded border px-2 py-1"
              />
            </label>

            <button
              type="submit"
              formAction={addToCart.bind(null, product.id)}
              disabled={product.available === 0}
              className="rounded border px-4 py-1 cursor-pointer"
            >
              Adicionar ao carrinho
            </button>
          </div>

          <div className="h-px w-full bg-white mx-auto my-2" />

          <div className="gap-4 flex items-center justify-between w-full">
            <label className="flex items-center mt-2 gap-2">
              Cartão de teste:
              <select
                name="cardLast4"
                className="bg-gray-600 border border-white p-2"
                defaultValue="0001"
              >
                {TEST_CARDS.map((card) => (
                  <option key={card} value={card}>
                    Final {card}: {TEST_CARD_LABELS[card]}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="submit"
              className="rounded bg-zinc-900 px-4 py-1 text-white cursor-pointer"
            >
              Comprar Agora
            </button>
          </div>
        </form>
      )}
    </>
  );
}
