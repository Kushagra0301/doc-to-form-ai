"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Tooltip } from "radix-ui";
import { Toaster } from "sonner";
import { useState } from "react";
import { useTheme } from "@/lib/theme";
import { ApiError } from "@/lib/api";

// App-wide providers: TanStack Query (server data), tooltips, and toasts.
export function Providers({ children }: { children: React.ReactNode }) {
  // useState so one QueryClient lives for the whole session, not one per render.
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 10_000,
            // Asking again won't change "sign in first", "not shared with you" or "not found".
            retry: (count, e) => count < 1 && !(e instanceof ApiError && e.status >= 400 && e.status < 500),
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  const { theme } = useTheme();

  return (
    <QueryClientProvider client={queryClient}>
      <Tooltip.Provider>{children}</Tooltip.Provider>
      <Toaster
        theme={theme}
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
