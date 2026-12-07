import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource/ibm-plex-mono/400.css";
import "./globals.css";
import { Providers } from "@/components/providers";
import { AppShell } from "@/components/app-shell";
import { themeScript } from "@/lib/theme-script";
import { Preloader } from "@/components/motion/preloader";
import { CommandMenu } from "@/components/command-menu";

export const metadata: Metadata = {
  title: { default: "Doc-to-Form", template: "%s · Doc-to-Form" },
  description: "Turn Word and PDF documents into editable, working forms with AI.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0f0f0f" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The theme script adds "dark" to <html> before React loads, so React must not complain about it.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <Providers>
          <Preloader />
          <AppShell>{children}</AppShell>
          <CommandMenu />
        </Providers>
      </body>
    </html>
  );
}
