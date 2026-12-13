import type { Metadata } from "next";
import { AppTypography } from "@/components/app-typography";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AppTypography>{children}</AppTypography>;
}
