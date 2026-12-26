import type { NextConfig } from "next";
import { writeMenu } from "./lib/menu.ts";
import { personalWidgets } from "./lib/widgets.ts";

// the header buttons: menu/items.ts, listed from the numbered folders in menu/public/ and menu/personal/
writeMenu(process.cwd());

// No compression: gzip would hold back the live-update stream.
// The top row's personal widgets: the gitignored widgets/personal/index.tsx if there is one, else none. Read at build time, so adding or removing it needs a rebuild.
// the Metrics page was called Flow; old links still land on it
const config: NextConfig = { redirects: async () => [{ source: "/flow", destination: "/metrics", permanent: true }], compress: false, poweredByHeader: false, turbopack: { resolveAlias: { "@personal-widgets": personalWidgets(process.cwd()) } } };
export default config;
