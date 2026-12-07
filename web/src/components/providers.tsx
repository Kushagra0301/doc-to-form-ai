"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Tooltip } from "radix-ui";
import { Toaster } from "sonner";
import { useState } from "react";

// App-wide providers: TanStack Query (server data), tooltips, and toasts.
export function Providers({ children }: { children: React.ReactNode }) {
  // useState so one QueryClient lives for the whole session, not one per render.
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 10_000, retry: 1, refetchOnWindowFocus: false },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <Tooltip.Provider>{children}</Tooltip.Provider>
      <Toaster
        position="bottom-right"
        toastOptions={{
          style: {
            fontFamily: "var(--font-sans)",
            borderRadius: "var(--radius-panel)",
            border: "1px solid var(--rule)",
            boxShadow: "var(--shadow-float)",
          },
        }}
      />
    </QueryClientProvider>
  );
}
