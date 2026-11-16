import { cn } from "@/lib/utils";

export function DemoBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-7 shrink-0 items-center rounded-full border border-primary/20 bg-white/55 px-3 text-xs font-medium whitespace-nowrap text-muted-foreground backdrop-blur",
        className,
      )}
    >
      Datos de ejemplo
    </span>
  );
}
