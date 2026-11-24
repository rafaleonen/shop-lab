import { db, users } from "@shop/db";

export async function listUsers() {
  return db.select().from(users).orderBy(users.id);
}
