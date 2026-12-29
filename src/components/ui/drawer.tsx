"use client";

import React, { useEffect, useCallback } from "react";
import { X } from "lucide-react";

export interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: "md" | "lg" | "xl";
}

export function Drawer({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer,
  width = "lg",
}: DrawerProps) {
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    },
    [onClose]
  );

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleKeyDown);
    } else {
      document.body.style.overflow = "unset";
    }
    return () => {
      document.body.style.overflow = "unset";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, handleKeyDown]);

  if (!isOpen) return null;

  const widthStyles = {
    md: "max-w-md",
    lg: "max-w-lg",
    xl: "max-w-2xl",
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-surface-950/40 backdrop-blur-xs transition-opacity"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
      />

      <div
        className="fixed inset-y-0 right-0 flex pl-10 max-w-full"
        onClick={(e) => {
          e.stopPropagation();
        }}
      >
        <div
          className={`w-screen ${widthStyles[width]} bg-white shadow-2xl border-l border-surface-200 flex flex-col z-10 animate-in slide-in-from-right duration-200`}
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            e.stopPropagation();
          }}
        >
          {/* Header */}
          <div className="p-6 border-b border-surface-100 flex items-start justify-between gap-4 bg-surface-50/50">
            <div>
              {title && <h2 className="text-base font-semibold text-surface-900 leading-snug">{title}</h2>}
              {subtitle && <p className="text-xs text-surface-500 mt-1">{subtitle}</p>}
            </div>
            <button
              onClick={onClose}
              aria-label="Close drawer"
              className="w-8 h-8 rounded-lg text-surface-400 hover:text-surface-700 hover:bg-surface-100 flex items-center justify-center transition shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 overflow-y-auto flex-1 space-y-6 text-sm text-surface-700">
            {children}
          </div>

          {/* Footer */}
          {footer && (
            <div className="p-4 bg-surface-50 border-t border-surface-100 flex items-center justify-end gap-3">
              {footer}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
