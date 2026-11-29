import { ApiError, apiFetch } from "@/lib/api";
import { checkoutCart, removeCartItem } from "@/store/actions/cart";
import { formatPrice } from "@/utils/format";
import {
  TEST_CARD_LABELS,
  TEST_CARDS,
  type CartItem,
  type CartItemIssue,
  type CartView as Cart,
} from "@shop/shared";
import { io } from "next/cache";
import Link from "next/link";
import { CartQuantityInput } from "./cart-quantity-input";

const ISSUE_MESSAGES: Record<CartItemIssue, (item: CartItem) => string> = {
  unavailable: () => "Produto não está mais à venda. Remova do carrinho.",
  out_of_stock: () => "Esgotado. Remova do carrinho ou aguarde reposição.",
  insufficient_stock: (item) =>
    `Só ${item.available} disponível(is). Diminua a quantidade.`,
};

export async function CartView({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  let cart: Cart;
  try {
    cart = await apiFetch<Cart>("/cart");
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      return (
        <p className="text-sm text-zinc-400">
          Escolha um usuário no topo para ver o carrinho.
        </p>
      );
    }
    if (err instanceof ApiError && err.status === 503) {
      return (
        <p className="text-sm text-red-300">
          Carrinho indisponível no momento. Tente de novo em instantes.
        </p>
      );
    }
    throw err;
  }

  if (cart.items.length === 0) {
    return (
      <p className="text-zinc-300">
        Seu carrinho está vazio.{" "}
        <Link href="/" className="underline">
          Ver produtos
        </Link>
      </p>
    );
  }

  // a chave precisa ser nova a cada request: io() exclui o que vem depois
  // do prerender (build/prefetch), onde um valor aleatório seria "congelado"
  await io();
  const idempotencyKey = crypto.randomUUID();

  return (
    <>
      {error && (
        <p className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <ul className="grid gap-4">
        {cart.items.map((item) => (
          <li
            key={item.productId}
            data-issue={item.issue !== null}
            className="rounded border bg-gray-600 p-4 data-[issue=true]:border-red-400"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <Link
                  href={`/products/${item.productId}`}
                  className="text-xl font-medium hover:underline"
                >
                  {item.name ?? `Produto #${item.productId}`}
                </Link>
                {item.priceCents !== null && (
                  <p className="text-sm text-zinc-100">
                    {formatPrice(item.priceCents)} cada
                  </p>
                )}
              </div>
              <p className="font-medium">{formatPrice(item.subtotalCents)}</p>
            </div>

            {item.issue && (
              <p className="mt-2 text-sm text-red-300">
                {ISSUE_MESSAGES[item.issue](item)}
              </p>
            )}

            <div className="mt-3 flex items-center gap-2">
              {item.issue !== "unavailable" && (
                <CartQuantityInput
                  productId={item.productId}
                  quantity={item.quantity}
                />
              )}
              <form action={removeCartItem.bind(null, item.productId)}>
                <button
                  type="submit"
                  className="rounded px-3 py-1 text-sm text-red-300 hover:underline cursor-pointer"
                >
                  Remover
                </button>
              </form>
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-6 rounded border bg-gray-600 p-4">
        <p className="flex justify-between text-lg">
          <span>{cart.itemCount} item(ns)</span>
          <span className="font-semibold">{formatPrice(cart.totalCents)}</span>
        </p>

        <form
          action={checkoutCart}
          className="mt-4 flex flex-wrap items-center justify-between gap-2"
        >
          <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
          <label className="text-sm">
            Cartão de teste:{" "}
            <select
              name="cardLast4"
              defaultValue="0001"
              className="bg-gray-600 border border-white p-2"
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
            disabled={!cart.canCheckout}
            className="rounded bg-zinc-900 px-4 py-1 text-white disabled:opacity-50 cursor-pointer"
          >
            Finalizar compra
          </button>
        </form>
        {!cart.canCheckout && (
          <p className="mt-2 text-sm text-red-300">
            Resolva os avisos acima para finalizar.
          </p>
        )}
      </div>
    </>
  );
}
