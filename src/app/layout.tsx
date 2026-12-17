import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Matteprøven | Matematisk ferdighetstest",
  description: "En fokusert matematikkprøve for inviterte deltakere.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="nb">
      <body>{children}</body>
    </html>
  );
}
