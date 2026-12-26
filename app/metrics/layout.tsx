import type { Metadata } from "next";
import "./flow.css";

export const metadata: Metadata = { title: "Metrics · Scylla" };

export default function MetricsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
