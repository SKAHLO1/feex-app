export const dynamic = "force-dynamic";
export const metadata = { title: "Feex — Wallet to card" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="stylesheet" href="/feex.css" />
        <link rel="stylesheet" href="/actions.css" />
        <link rel="stylesheet" href="/theme.css" />
      </head>
      <body>{children}</body>
    </html>
  );
}
