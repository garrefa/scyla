import type { NextConfig } from "next";
import { personalWidgets } from "./lib/widgets.ts";

// No compression: gzip would hold back the live-update stream.
// The top row's personal widgets: the gitignored widgets/personal/index.tsx if there is one, else none. Read at build time, so adding or removing it needs a rebuild.
const config: NextConfig = { compress: false, poweredByHeader: false, turbopack: { resolveAlias: { "@personal-widgets": personalWidgets(process.cwd()) } } };
export default config;
