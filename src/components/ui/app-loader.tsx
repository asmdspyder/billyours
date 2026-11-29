import { cn } from "@/lib/utils";

const SIZE_CLASSES = {
  xs: "size-3.5",
  sm: "size-4",
  md: "size-5",
  lg: "size-8",
} as const;

export type AppLoaderSize = keyof typeof SIZE_CLASSES;

interface AppLoaderProps {
  size?: AppLoaderSize;
  /** Visible text beside the spinner. It inherits the surrounding typography. */
  label?: string;
  /** `brand` paints the spinner blue; `current` inherits the text colour (use inside buttons). */
  tone?: "brand" | "current";
  /** Hides the loader from assistive tech when nearby text already announces the loading state. */
  decorative?: boolean;
  className?: string;
}

/**
 * The single loading indicator for the app. Server-component safe (no hooks).
 * The spinner itself is drawn by the `.app-loader` class in globals.css.
 */
export function AppLoader({
  size = "md",
  label,
  tone = "brand",
  decorative = false,
  className,
}: AppLoaderProps) {
  return (
    <span
      role={decorative ? undefined : "status"}
      aria-hidden={decorative || undefined}
      className={cn("inline-flex items-center gap-2", className)}
    >
      <span
        className={cn("app-loader", SIZE_CLASSES[size], tone === "brand" && "text-blue-600")}
        aria-hidden="true"
      />
      {label ? <span>{label}</span> : !decorative && <span className="sr-only">Loading</span>}
    </span>
  );
}
