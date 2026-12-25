// Serves the decision-docs folder's generated pages on the dashboard's own origin, so the card's window can read the page's prompt.
import fs from "node:fs";
import path from "node:path";
import { PART, docsDir, generated } from "../../../lib/docs";

export const runtime = "nodejs";

const nope = () => new Response("not found", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const parts = (await params).path;
  if (!parts.every((p) => PART.test(p)) || !parts.at(-1)!.endsWith(".html")) return nope();
  let file: string;
  try {
    const root = fs.realpathSync(docsDir());
    file = fs.realpathSync(path.join(root, ...parts));
    if (!file.startsWith(root + path.sep) || !fs.statSync(file).isFile()) return nope();
  } catch {
    return nope();
  }
  const html = fs.readFileSync(file, "utf8");
  if (!generated(html)) return nope();
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Frame-Options": "SAMEORIGIN",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
