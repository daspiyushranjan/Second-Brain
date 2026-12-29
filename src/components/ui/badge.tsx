import React from "react";

export type BadgeVariant = "default" | "success" | "warning" | "error" | "info" | "purple" | "outline";
export type BadgeSize = "sm" | "md";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  children: React.ReactNode;
  variant?: BadgeVariant;
  size?: BadgeSize;
  dot?: boolean;
  className?: string;
}

export function Badge({
  children,
  variant = "default",
  size = "md",
  dot = false,
  className = "",
  ...props
}: BadgeProps) {
  const variantStyles: Record<BadgeVariant, { container: string; dot: string }> = {
    default: {
      container: "bg-surface-100 text-surface-800 border-surface-200",
      dot: "bg-surface-500",
    },
    success: {
      container: "bg-emerald-50 text-emerald-700 border-emerald-200",
      dot: "bg-emerald-500",
    },
    warning: {
      container: "bg-amber-50 text-amber-700 border-amber-200",
      dot: "bg-amber-500",
    },
    error: {
      container: "bg-rose-50 text-rose-700 border-rose-200",
      dot: "bg-rose-500",
    },
    info: {
      container: "bg-brand-50 text-brand-700 border-brand-200",
      dot: "bg-brand-500",
    },
    purple: {
      container: "bg-purple-50 text-purple-700 border-purple-200",
      dot: "bg-purple-500",
    },
    outline: {
      container: "bg-transparent text-surface-700 border-surface-300",
      dot: "bg-surface-400",
    },
  };

  const sizeStyles: Record<BadgeSize, string> = {
    sm: "text-[10px] px-1.5 py-0.5 gap-1",
    md: "text-xs px-2.5 py-1 gap-1.5",
  };

  return (
    <span
      className={`inline-flex items-center rounded-full font-medium border ${variantStyles[variant].container} ${sizeStyles[size]} ${className}`}
      {...props}
    >
      {dot && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${variantStyles[variant].dot}`} />}
      {children}
    </span>
  );
}
