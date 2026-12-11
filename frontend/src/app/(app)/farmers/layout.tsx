import type { Metadata } from "next";
import type { ReactNode } from "react";

// A segment with a plain title stops the root template reaching the pages under it (Register a farmer), so the
// template is set again here. Next 16 docs, generate-metadata, "title.template".
export const metadata: Metadata = { title: { default: "Farmers", template: "%s | Mwanyi Ai" } };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
