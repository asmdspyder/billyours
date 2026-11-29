import { PageLoader } from "@/components/ui/page-loader";

export default function AppLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[60vh] flex-1 animate-in items-center justify-center p-8 fade-in duration-300"
    >
      <PageLoader label="Loading" />
    </div>
  );
}
