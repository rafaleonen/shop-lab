"use client";

import { updateCartItem } from "@/store/actions/cart";
import { MAX_CART_ITEM_QUANTITY } from "@shop/shared";
import { useEffect, useRef, useState, useTransition } from "react";

const DEBOUNCE_MS = 500;

export function CartQuantityInput({
  productId,
  quantity,
}: {
  productId: number;
  quantity: number;
}) {
  const [value, setValue] = useState(String(quantity));
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastSent = useRef(quantity); // evita reenviar o mesmo valor (timer + blur)

  // o servidor é a fonte da verdade: quando a prop muda, ajusta o estado
  // durante o render (sem effect), evitando um render extra em cascata
  // https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes
  const [prevQuantity, setPrevQuantity] = useState(quantity);
  if (quantity !== prevQuantity) {
    setPrevQuantity(quantity);
    setValue(String(quantity));
  }

  // ref não pode ser escrita durante o render; effect sem setState é ok
  useEffect(() => {
    lastSent.current = quantity;
  }, [quantity]);

  // não deixa um envio agendado "vivo" se o item for removido da tela
  useEffect(() => () => clearTimeout(timer.current), []);

  function commit(raw: string) {
    clearTimeout(timer.current);

    const next = Number(raw);
    if (!Number.isInteger(next) || next < 1 || next > MAX_CART_ITEM_QUANTITY) {
      setError(`Quantidade entre 1 e ${MAX_CART_ITEM_QUANTITY}`);
      return;
    }
    if (next === lastSent.current) return; // nada novo para enviar

    lastSent.current = next;
    startTransition(async () => {
      const result = await updateCartItem(productId, next);
      if (result.error) {
        setError(result.error); // ex.: "Só há 2 unidade(s) de ..."
        setValue(String(quantity)); // volta para o valor salvo
        lastSent.current = quantity;
      } else {
        setError(null);
      }
    });
  }

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const raw = event.target.value;
    setValue(raw);
    setError(null);
    clearTimeout(timer.current); // cancela o envio anterior
    timer.current = setTimeout(() => commit(raw), DEBOUNCE_MS); // agenda um novo
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <input
          type="number"
          value={value}
          onChange={handleChange}
          onBlur={() => commit(value)} // saiu do campo: envia na hora
          min={1}
          max={MAX_CART_ITEM_QUANTITY}
          aria-busy={isPending}
          className="w-20 rounded border px-2 py-1"
        />
        {isPending && <span className="text-xs text-zinc-300">Salvando…</span>}
      </div>
      {error && <p className="text-xs text-red-300">{error}</p>}
    </div>
  );
}
