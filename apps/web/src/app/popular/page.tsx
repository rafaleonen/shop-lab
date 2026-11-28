import { PopularProductList } from "@/components/products/popular-product-list";
import { Suspense } from "react";

export default async function PopularProductsPage() {
  return (
    <section>
      <h1 className="mb-4 text-2xl font-semibold">Mais vendidos</h1>
      <Suspense fallback={<p>Carregando produtos mais vendidos...</p>}>
        <PopularProductList />
      </Suspense>
    </section>
  );
}
