"use client";
import { usePathname } from "next/navigation";

export default function Metrics() {
  return <a href="/metrics" aria-current={usePathname() === "/metrics" ? "page" : undefined}>Metrics</a>;
}
