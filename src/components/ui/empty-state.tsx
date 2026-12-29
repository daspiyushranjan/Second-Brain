import React from "react";
import { LucideIcon } from "lucide-react";
import { Button } from "./button";

export interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionText?: string;
  onAction?: () => void;
  secondaryActionText?: string;
  onSecondaryAction?: () => void;
  endpoint?: string;
  compact?: boolean;
  className?: string;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionText,
  onAction,
  secondaryActionText,
  onSecondaryAction,
  endpoint,
  compact = false,
  className = "",
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center bg-white rounded-xl border border-dashed border-surface-300 ${
        compact ? "p-6" : "p-12"
      } ${className}`}
    >
      <div
        className={`rounded-2xl bg-brand-50 flex items-center justify-center text-brand-600 mb-4 ${
          compact ? "w-10 h-10" : "w-14 h-14"
        }`}
      >
        <Icon className={compact ? "w-5 h-5" : "w-7 h-7"} />
      </div>
      <h3 className="text-base font-semibold text-surface-900 mb-1">{title}</h3>
      <p className="text-xs text-surface-500 max-w-md mb-4 leading-relaxed">{description}</p>
      
      {endpoint && (
        <div className="mb-4">
          <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-mono bg-surface-100 text-surface-600 rounded border border-surface-200">
            Source: {endpoint} (empty)
          </span>
        </div>
      )}

      {(actionText || secondaryActionText) && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {actionText && onAction && (
            <Button size="sm" onClick={onAction}>
              {actionText}
            </Button>
          )}
          {secondaryActionText && onSecondaryAction && (
            <Button size="sm" variant="outline" onClick={onSecondaryAction}>
              {secondaryActionText}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
