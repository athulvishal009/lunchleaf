import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Providers } from "./providers";
import { UserBar } from "./UserBar";

export const metadata: Metadata = {
  title: "Lunch Leaf - Wrapped with Love",
  description:
    "Lunch Leaf - homemade Kerala pothichoru, thoughtfully prepared",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>
        <Providers>
          <UserBar />
          {children}
        </Providers>
      </body>
    </html>
  );
}