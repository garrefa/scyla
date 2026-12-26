import type { Metadata, Viewport } from "next";
import "./odd-humans.css"; // a copy of oh-brand/tokens/odd-humans.css, with the font paths changed
import "./globals.css";
import { Footer } from "./footer";
import { Shell } from "./notices";

export const metadata: Metadata = { title: "Scylla" };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

// before the first paint, so a saved theme doesn't flash and the notifications panel doesn't jump
const theme = `try{var t=localStorage.getItem("oh-theme")}catch(e){}document.documentElement.dataset.theme=t==="dark"||t==="light"?t:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";try{var n=localStorage.getItem("dashboard-notices")}catch(e){}document.documentElement.dataset.notices=n==="closed"||matchMedia("(width < 768px)").matches?"closed":"open"`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: theme }} />
        <Shell>
          {children}
          <Footer />
        </Shell>
      </body>
    </html>
  );
}
