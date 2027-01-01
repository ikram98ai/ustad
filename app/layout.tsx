import "@radix-ui/themes/styles.css";
import "./theme-config.css";
import "./globals.css";
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Suspense } from "react";
import NavBtm from "./NavBtm";
import TopNav from "./components/TopNav";
import { Theme } from "@radix-ui/themes";
import AuthProvider from "./auth/Provider";
import QueryClientProvider from "./QueryClientProvider";
import { Toaster } from "react-hot-toast";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: { default: "Ustad", template: "%s | Ustad" },
  description:
    "Ustad connects you with skilled local pros — browse gigs, chat with ustads, and track your orders.",
};

const inkIcon = {
  primary: "var(--color-ink)",
  secondary: "var(--color-on-ink)",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Applies the stored (or system) theme before first paint to avoid a flash.
  const themeInit = `try{var t=localStorage.getItem("ustad-theme");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body className={inter.className}>
        <QueryClientProvider>
          <AuthProvider>
            <Theme accentColor="gray" grayColor="gray" radius="large">
              <div className="flex h-dvh flex-col">
                <Suspense>
                  <TopNav />
                </Suspense>
                <main className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-24 lg:px-8 lg:pb-8">
                  {children}
                </main>
              </div>
              <Suspense>
                <NavBtm />
              </Suspense>
              <Toaster
                position="top-center"
                toastOptions={{
                  style: {
                    maxWidth: 420,
                    padding: "12px 16px",
                    borderRadius: 16,
                    background: "var(--color-canvas)",
                    color: "var(--color-ink)",
                    boxShadow: "var(--shadow-card)",
                    fontSize: 14,
                  },
                  success: { iconTheme: inkIcon },
                  error: { iconTheme: inkIcon },
                }}
              />
            </Theme>
          </AuthProvider>
        </QueryClientProvider>
      </body>
    </html>
  );
}
