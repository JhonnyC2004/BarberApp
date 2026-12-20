import { Loader2 } from "lucide-react";

export type SpinnerSize = "sm" | "md" | "lg";

export interface SpinnerProps {
  size?: SpinnerSize;
  label?: string;
  decorative?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<SpinnerSize, string> = {
  sm: "h-4 w-4",
  md: "h-5 w-5",
  lg: "h-7 w-7",
};

export function Spinner({ size = "md", label, decorative = false, className = "" }: SpinnerProps) {
  if (decorative) {
    return (
      <Loader2
        aria-hidden="true"
        className={`animate-spin ${SIZE_CLASSES[size]} ${className}`.trim()}
      />
    );
  }

  return (
    <span role="status" className={`inline-flex items-center gap-2 ${className}`.trim()}>
      <Loader2 className={`animate-spin ${SIZE_CLASSES[size]}`} aria-hidden="true" />
      {label ? (
        <span className="text-sm">{label}</span>
      ) : (
        <span className="sr-only">Cargando...</span>
      )}
    </span>
  );
}
