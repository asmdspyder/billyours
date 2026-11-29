import { Check } from "lucide-react";
import styles from "./page-loader.module.css";

interface PageLoaderProps {
  /** Visible message under the animation. */
  label?: string;
  /** Freezes the animation, e.g. while the loader is hidden. */
  paused?: boolean;
  /** Called after one complete receipt-print cycle. */
  onCycleComplete?: () => void;
}

/**
 * Full-page loading illustration: a receipt printing out of a small printer and
 * getting stamped as paid, on a loop. Purely decorative; the label carries the
 * meaning. Server-component safe (no hooks).
 */
export function PageLoader({ label = "Loading", paused = false, onCycleComplete }: PageLoaderProps) {
  return (
    <div className={`${styles.root} flex flex-col items-center gap-3`} data-paused={paused || undefined}>
      <div className={styles.stage} aria-hidden="true">
        <div className={styles.printer}>
          <span className={styles.light} />
        </div>
        <div className={styles.slot}>
          <div className={styles.paper} onAnimationIteration={onCycleComplete}>
            <span className={styles.header} />
            <span className={styles.row}>
              <span className={styles.lineLong} />
              <span className={styles.lineShort} />
            </span>
            <span className={styles.row}>
              <span className={styles.lineLong} />
              <span className={styles.lineShort} />
            </span>
            <span className={styles.row}>
              <span className={styles.lineLong} />
              <span className={styles.lineShort} />
            </span>
            <span className={styles.divider} />
            <span className={styles.total}>
              <span className={styles.totalLabel} />
              <span className={styles.stamp}>
                <Check strokeWidth={4} />
              </span>
            </span>
          </div>
        </div>
      </div>

      <p className="flex items-center whitespace-nowrap text-sm font-medium leading-5 text-slate-700">
        {label}
        <span className={styles.dots} aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
      </p>
    </div>
  );
}
