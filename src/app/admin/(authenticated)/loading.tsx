import { PageLoader } from "@/components/ui/page-loader";

export default function AdminLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[60vh] flex-1 items-center justify-center p-8"
    >
      <PageLoader label="Loading" />
    </div>
  );
}
