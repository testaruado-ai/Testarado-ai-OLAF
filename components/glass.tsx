import { cn } from "@/lib/utils";

type Props<T extends React.ElementType> = {
  as?: T;
  className?: string;
  children?: React.ReactNode;
} & Omit<React.ComponentPropsWithoutRef<T>, "as" | "className" | "children">;

export function GlassPanel<T extends React.ElementType = "div">({
  as,
  className,
  children,
  ...rest
}: Props<T>) {
  const Tag: React.ElementType = as ?? "div";
  return (
    <Tag className={cn("glass", className)} {...rest}>
      {children}
    </Tag>
  );
}
