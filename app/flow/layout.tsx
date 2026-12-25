import type { Metadata } from "next";
import "./flow.css";

export const metadata: Metadata = { title: "Flow · Dashboard" };

export default function FlowLayout({ children }: { children: React.ReactNode }) {
  return children;
}
