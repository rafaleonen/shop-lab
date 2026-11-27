import { ProductList } from "@/components/products/product-list";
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
