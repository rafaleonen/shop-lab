import { sql } from "drizzle-orm";
import { db, pool } from "./client";
import { inventory, products, stockMovements, users } from "./schema";

async function main() {
  // Limpa tudo e zera os ids, para o seed poder rodar quantas vezes você quiser
  await db.execute(sql`
    TRUNCATE order_events, stock_movements, inventory, order_items, orders, products, users
    RESTART IDENTITY CASCADE
  `);

  await db.insert(users).values([
    {
      name: "Ana",
      email: "ana@shop.local",
      role: "customer",
      phone: "+5511900000001",
    },
    {
      name: "Bruno",
      email: "bruno@shop.local",
      role: "customer",
      phone: "+5511900000002",
    },
    {
      name: "Maria",
      email: "maria@shop.local",
      role: "customer",
      phone: "+5511900000003",
    },
    {
      name: "Carlos",
      email: "carlos@shop.local",
      role: "admin",
      phone: "+5511900000004",
    },
  ]);

  const productsData = [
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
    {
      name: "Cabo de rede CAT6",
      description: "10 metros, conector RJ45",
      priceCents: 3990,
      stock: 45,
    },
    {
      name: "Modem Wi-Fi 6",
      description: "Dual Band, velocidade de até 3000 Mbps",
      priceCents: 45990,
      stock: 8,
    },
    {
      name: "Placa de vídeo RTX 4060",
      description: "8GB GDDR6, PCI Express 4.0",
      priceCents: 189990,
      stock: 6,
    },
    {
      name: "Gabinete Gamer",
      description: "Mid Tower, lateral em vidro temperado, 4 fans RGB",
      priceCents: 32990,
      stock: 10,
    },
    {
      name: "SSD NVMe 1TB",
      description: "PCIe 4.0, leitura de até 5000 MB/s",
      priceCents: 49990,
      stock: 20,
    },
    {
      name: "Memória RAM DDR5 16GB",
      description: "5600MHz, DIMM, CL40",
      priceCents: 28990,
      stock: 18,
    },
    {
      name: "Fonte ATX 750W",
      description: "80 Plus Bronze, PFC ativo",
      priceCents: 37990,
      stock: 7,
    },
  ];

  const inserted = await db
    .insert(products)
    .values(productsData.map(({ stock, ...catalog }) => catalog))
    .returning({ id: products.id, name: products.name });

  // liga cada produto ao seu estoque pelo nome (não depende da ordem do RETURNING)
  const stockByName = new Map(productsData.map((p) => [p.name, p.stock]));
  const stockRows = inserted.map((p) => ({
    productId: p.id,
    onHand: stockByName.get(p.name) ?? 0,
  }));

  await db.insert(inventory).values(stockRows);

  // cada entrada de estoque vira um movimento de reposição (a webcam, com 0, não gera)
  await db.insert(stockMovements).values(
    stockRows
      .filter((r) => r.onHand > 0)
      .map((r) => ({
        productId: r.productId,
        type: "restock" as const,
        quantity: r.onHand,
      })),
  );

  console.log("Seed concluído");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
