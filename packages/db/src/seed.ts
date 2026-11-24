import { sql } from "drizzle-orm";
import { db, pool } from "./client";
import { products, users } from "./schema";

async function main() {
  // Limpa tudo e zera os ids, para o seed poder rodar quantas vezes você quiser
  await db.execute(
    sql`TRUNCATE order_items, orders, products, users RESTART IDENTITY CASCADE`,
  );

  await db.insert(users).values([
    { name: "Ana", email: "ana@shop.local", role: "customer" },
    { name: "Bruno", email: "bruno@shop.local", role: "customer" },
    { name: "Carlos", email: "carlos@shop.local", role: "admin" },
  ]);

  await db.insert(products).values([
    {
      name: "Teclado mecânico",
      description: "Switches marrons, ABNT2",
      priceCents: 34990,
      stock: 15,
    },
    {
      name: "Mouse sem fio",
      description: "Sensor 16k DPI",
      priceCents: 18990,
      stock: 30,
    },
    {
      name: 'Monitor 27"',
      description: "IPS, 144Hz",
      priceCents: 159900,
      stock: 5,
    },
    {
      name: "Headset",
      description: "Som surround 7.1",
      priceCents: 42900,
      stock: 12,
    },
    {
      name: "Webcam Full HD",
      description: "1080p, 60fps",
      priceCents: 29990,
      stock: 0,
    },
  ]);

  console.log("Seed concluído");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
