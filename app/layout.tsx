import type { ReactNode } from "react";

export const metadata = {
  title: "Quran Finder",
  description: "Semantic Quran search engine",
};

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}