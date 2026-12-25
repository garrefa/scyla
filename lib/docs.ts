import path from "node:path";

export const docsDir = () => process.env.DASHBOARD_DOCS || path.join(process.cwd(), "..", "decision-docs");
export const PART = /^[\w-][\w.-]*$/;

// Only a page the oh-brand generator built: it carries its page type and a CSP that runs nothing but its own hashed scripts and loads nothing.
export function generated(html: string): boolean {
  const head = html.slice(0, 4000);
  const csp = head.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/)?.[1] ?? "";
  return /<html [^>]*data-page-type="(decision|reading|status)"/.test(head) && csp.startsWith("default-src 'none';") && !/unsafe|\*|https?:/.test(csp);
}

