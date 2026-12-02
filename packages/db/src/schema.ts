import { relations, sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";
import { ORDER_STATUSES, ROLES, STOCK_MOVEMENT_TYPES } from "@shop/shared";

// Enums nativos do Postgres, gerados a partir dos arrays do @shop/shared
export const roleEnum = pgEnum("role", ROLES);
export const orderStatusEnum = pgEnum("order_status", ORDER_STATUSES);
export const stockMovementTypeEnum = pgEnum(
  "stock_movement_type",
  STOCK_MOVEMENT_TYPES,
);

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  phone: text("phone"),
  role: roleEnum("role").notNull().default("customer"),
});

export const products = pgTable("products", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  priceCents: integer("price_cents").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const orders = pgTable(
  "orders",
  {
    id: serial("id").primaryKey(),
    idempotencyKey: text("idempotency_key").unique(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id),
    status: orderStatusEnum("status").notNull().default("pending"),
    totalCents: integer("total_cents").notNull(),
    cardLast4: text("card_last4").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("orders_user_id_idx").on(t.userId),
    unique("orders_user_idempotency_key_unique").on(t.userId, t.idempotencyKey),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    quantity: integer("quantity").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
  },
  (t) => [index("order_items_order_id_idx").on(t.orderId)],
);

//  histórico de status do pedido
export const orderEvents = pgTable(
  "order_events",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    status: orderStatusEnum("status").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("order_events_order_id_idx").on(t.orderId)],
);

// stock
export const inventory = pgTable(
  "inventory",
  {
    productId: integer("product_id")
      .primaryKey()
      .references(() => products.id, { onDelete: "cascade" }),
    onHand: integer("on_hand").notNull().default(0),
    reserved: integer("reserved").notNull().default(0),
  },
  (t) => [
    // segunda proteção: o próprio Postgres recusa reservar mais do que existe
    check(
      "inventory_reserved_check",
      sql`${t.reserved} >= 0 AND ${t.reserved} <= ${t.onHand}`,
    ),
  ],
);

// livro-caixa do estoque
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: serial("id").primaryKey(),
    idempotencyKey: text("idempotency_key").unique(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    orderId: integer("order_id").references(() => orders.id), // null em reposições
    type: stockMovementTypeEnum("type").notNull(),
    quantity: integer("quantity").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("stock_movements_quantity_check", sql`${t.quantity} > 0`), // o tipo diz o sinal
    index("stock_movements_product_id_idx").on(t.productId),
  ],
);

export const shipments = pgTable(
  "shipments",
  {
    id: serial("id").primaryKey(),
    // Sem .references(): orders é de outro serviço. UNIQUE = idempotência do consumer
    // (mensagem duplicada → INSERT ... ON CONFLICT (order_id) DO NOTHING).nsumer.
    orderId: integer("order_id").notNull().unique(),
    deliverAt: timestamp("deliver_at", { withTimezone: true }).notNull(),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    // Contexto W3C (traceparent) do envio, para o loop continuar o mesmo trace.
    traceContext: jsonb("trace_context")
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    // Índice parcial: só as entregas pendentes, que são as que o loop procura.
    index("shipments_due_idx")
      .on(t.deliverAt)
      .where(sql`${t.deliveredAt} IS NULL`),
  ],
);

// Relations: não criam nada no banco. Servem para o db.query.* fazer joins:
// db.query.orders.findMany({ with: { items: { with: { product: true } } } })
export const usersRelations = relations(users, ({ many }) => ({
  orders: many(orders),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  user: one(users, { fields: [orders.userId], references: [users.id] }),
  items: many(orderItems),
  events: many(orderEvents),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
  product: one(products, {
    fields: [orderItems.productId],
    references: [products.id],
  }),
}));

export const orderEventsRelations = relations(orderEvents, ({ one }) => ({
  order: one(orders, {
    fields: [orderEvents.orderId],
    references: [orders.id],
  }),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  inventory: one(inventory),
}));
