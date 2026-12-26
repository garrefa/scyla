"use client";
// An example button: a link to the Metrics page. Skipped while its folder has no leading number; copy it to menu/personal/<number>-<name>/ (or rename it here) to show it.
import { usePathname } from "next/navigation";

export default function Metrics() {
  return <a href="/metrics" aria-current={usePathname() === "/metrics" ? "page" : undefined}>Metrics</a>;
}
