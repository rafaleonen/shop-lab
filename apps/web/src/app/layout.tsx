import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { apiFetch } from "@/lib/api";
import { cookies } from "next/headers";
import { User } from "@shop/shared";
import { selectUser } from "@/store/actions/user";
import Link from "next/link";
import { Suspense } from "react";
import { CartLink } from "@/components/cart/cart-link";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Shop Lab",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-screen bg-zinc-50 text-zinc-900">
        <header className="flex items-center justify-between border-b bg-gray-600 px-6 py-4">
          <nav className="flex items-center gap-4">
            <Link href="/" className="text-lg font-semibold">
              Shop Lab
            </Link>
            <Link href="/admin/orders" className="text-sm hover:underline">
              Admin
            </Link>
            <Link href="/orders" className="text-sm hover:underline">
              Pedidos
            </Link>
            <Link href="/products/popular" className="text-sm hover:underline">
              Mais vendidos
            </Link>
            <Suspense
              fallback={
                <Link href="/cart" className="text-sm hover:underline">
                  Meu carrinho
                </Link>
              }
            >
              <CartLink />
            </Suspense>
          </nav>
          <Suspense fallback={<span className="text-sm">Carregando...</span>}>
            <UserSwitcher />
          </Suspense>
        </header>

        <main className="mx-auto max-w-4xl p-6">{children}</main>
      </body>
    </html>
  );
}

async function UserSwitcher() {
  const users = await apiFetch<User[]>("/users");
  const currentId = (await cookies()).get("userId")?.value ?? "";

  return (
    <form action={selectUser} className="flex items-center gap-2 text-sm">
      <label htmlFor="userId">Usar como:</label>
      <select
        id="userId"
        name="userId"
        defaultValue={currentId}
        key={currentId}
        className="rounded border px-2 py-1 bg-gray-600"
      >
        <option value="">(anônimo)</option>
        {users.map((user) => (
          <option key={user.id} value={user.id}>
            {user.name} ({user.role})
          </option>
        ))}
      </select>
      <button
        type="submit"
        className="rounded bg-zinc-900 px-3 py-1 text-white"
      >
        Trocar
      </button>
    </form>
  );
}
