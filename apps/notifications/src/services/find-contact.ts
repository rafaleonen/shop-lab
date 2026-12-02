import { db, eq, users } from "@shop/db";

export type Contact = { name: string; email: string; phone: string | null };

// Somente leitura. O notifications nunca escreve em users.
export async function findContact(userId: number): Promise<Contact | null> {
  const [user] = await db
    .select({ name: users.name, email: users.email, phone: users.phone })
    .from(users)
    .where(eq(users.id, userId));
  return user ?? null;
}
