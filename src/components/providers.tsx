"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";

// pick-lists that rarely change; saving one in this app still refreshes it at once (query invalidation)
const LOOKUP_KEYS = [
  ["branches"], ["roles"], ["pricing"],
  ["billing", "services-active"], ["billing", "providers-active"], ["billing", "providers-all"],
];
import { Toaster } from "@/components/ui/sonner";
import { SuccessPopup } from "@/components/ui/success-popup";

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => {
      const client = new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      });
      for (const key of LOOKUP_KEYS) client.setQueryDefaults(key, { staleTime: 5 * 60_000 });
      return client;
  });
  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <SuccessPopup />
      <Toaster position="top-right" closeButton />
    </QueryClientProvider>
  );
}
