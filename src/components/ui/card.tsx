import React from "react";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  className?: string;
  hoverable?: boolean;
}

export function Card({ children, className = "", hoverable = false, ...props }: CardProps) {
  return (
    <div
      className={`bg-white rounded-xl border border-surface-200 shadow-sm p-6 ${
        hoverable ? "hover:border-surface-300 hover:shadow-md transition-all cursor-pointer" : ""
      } ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  description,
  action,
  children,
  className = "",
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex items-start justify-between gap-4 mb-4 pb-3 border-b border-surface-100 ${className}`}>
      {children ? (
        children
      ) : (
        <div>
          {title && <h3 className="text-base font-semibold text-surface-900 leading-tight">{title}</h3>}
          {description && <p className="text-xs text-surface-500 mt-1">{description}</p>}
        </div>
      )}
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function CardContent({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`space-y-4 ${className}`}>{children}</div>;
}

export function CardFooter({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`mt-4 pt-4 border-t border-surface-100 flex items-center justify-between gap-4 text-xs ${className}`}>
      {children}
    </div>
  );
}
