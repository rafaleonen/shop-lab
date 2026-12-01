"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// re-renderiza o Server Component da página a cada intervalo (sem estado no cliente)
export function AutoRefresh({ intervalMs = 30000 }: { intervalMs?: number }) {
  const router = useRouter();

  useEffect(() => {
    const id = setInterval(() => router.refresh(), intervalMs);
    return () => clearInterval(id);
  }, [router, intervalMs]);

  return null;
}
