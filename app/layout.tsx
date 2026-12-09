export const metadata = { title: "The 340-Day Code Review", description: "One one-line PR. Twelve Inngest primitives. Up to 340 days of waiting." };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: "#0f1115", color: "#e8e8ea", fontFamily: "ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif" }}>{children}</body>
    </html>
  );
}
