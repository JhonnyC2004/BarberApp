import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import type { ReactNode } from "react";

export type AlertVariant = "error" | "success" | "info";

export interface AlertDetail {
  field: string;
  message: string;
}

export interface AlertProps {
  variant?: AlertVariant;
  title?: string;
  details?: ReadonlyArray<AlertDetail>;
  className?: string;
  children: ReactNode;
}

const VARIANT_CONFIG: Record<
  AlertVariant,
  { container: string; icon: typeof Info; role: "alert" | "status" }
> = {
  error: {
    container:
      "border border-brand-red/30 border-l-4 border-l-brand-red bg-brand-red/5 text-brand-red-dark",
    icon: AlertCircle,
    role: "alert",
  },
  success: {
    container:
      "border border-brand-blue/30 border-l-4 border-l-brand-blue bg-brand-blue/5 text-brand-blue-dark",
    icon: CheckCircle2,
    role: "status",
  },
  info: {
    container:
      "border border-brand-border border-l-4 border-l-brand-ink bg-brand-surface text-brand-ink",
    icon: Info,
    role: "status",
  },
};

export function Alert({ variant = "info", title, details, className = "", children }: AlertProps) {
  const config = VARIANT_CONFIG[variant];
  const Icon = config.icon;
  const classes = ["flex items-start gap-3 rounded-lg p-3 text-sm", config.container, className]
    .filter(Boolean)
    .join(" ");

  return (
    <div role={config.role} className={classes}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-1">
        {title && <p className="m-0 font-semibold">{title}</p>}
        <div className="m-0">{children}</div>
        {details && details.length > 0 && (
          <ul className="m-0 mt-1 list-disc space-y-0.5 pl-4 text-xs">
            {details.map((detail, index) => (
              <li key={`${detail.field}-${index}`}>
                <span className="font-semibold">{detail.field}:</span> {detail.message}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
