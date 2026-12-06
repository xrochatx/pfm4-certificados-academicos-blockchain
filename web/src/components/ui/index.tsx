"use client";

import React from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  PauseCircle,
  ShieldAlert,
  XCircle,
} from "lucide-react";

// =============================================================================
// StatusBadge (Valid, Revoked, Expired, Pending, Active, Suspended)
// =============================================================================

export type StatusKind =
  | "Valid"
  | "Revoked"
  | "Expired"
  | "Pending"
  | "Active"
  | "Suspended";

const STATUS_STYLES: Record<
  StatusKind,
  { container: string; icon: React.ReactNode; label: string }
> = {
  Valid: {
    container: "bg-emerald-50 text-emerald-700 border-emerald-200",
    icon: <CheckCircle2 className="h-3.5 w-3.5" />,
    label: "Válido (Valid)",
  },
  Active: {
    container: "bg-emerald-50 text-emerald-700 border-emerald-200",
    icon: <CheckCircle2 className="h-3.5 w-3.5" />,
    label: "Activo (Active)",
  },
  Pending: {
    container: "bg-amber-50 text-amber-800 border-amber-200",
    icon: <Clock className="h-3.5 w-3.5" />,
    label: "Pendiente (Pending)",
  },
  Suspended: {
    container: "bg-amber-50 text-amber-800 border-amber-200",
    icon: <PauseCircle className="h-3.5 w-3.5" />,
    label: "Suspendido (Suspended)",
  },
  Expired: {
    container: "bg-orange-50 text-orange-800 border-orange-200",
    icon: <ShieldAlert className="h-3.5 w-3.5" />,
    label: "Expirado (Expired)",
  },
  Revoked: {
    container: "bg-rose-50 text-rose-700 border-rose-200",
    icon: <XCircle className="h-3.5 w-3.5" />,
    label: "Revocado (Revoked)",
  },
};

export function StatusBadge({
  status,
  compact = false,
}: {
  status: StatusKind;
  compact?: boolean;
}) {
  const cfg = STATUS_STYLES[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cfg.container}`}
    >
      {cfg.icon}
      <span>{compact ? status : cfg.label}</span>
    </span>
  );
}

// =============================================================================
// Button
// =============================================================================

type ButtonVariant = "primary" | "secondary" | "danger" | "outline" | "ghost";
type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-indigo-600 text-white hover:bg-indigo-700 focus-visible:ring-indigo-500 shadow-sm",
  secondary:
    "bg-slate-900 text-white hover:bg-slate-800 focus-visible:ring-slate-700 shadow-sm",
  danger:
    "bg-rose-600 text-white hover:bg-rose-700 focus-visible:ring-rose-500 shadow-sm",
  outline:
    "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 focus-visible:ring-indigo-500",
  ghost:
    "text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:ring-slate-400",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "px-3 py-1.5 text-xs",
  md: "px-4 py-2 text-sm",
  lg: "px-5 py-2.5 text-base",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  className = "",
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

// =============================================================================
// Card
// =============================================================================

export function Card({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`rounded-xl border border-slate-200 bg-white shadow-sm ${className}`}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
        {description && (
          <p className="mt-1 text-sm text-slate-500">{description}</p>
        )}
      </div>
      {action && <div>{action}</div>}
    </div>
  );
}

export function CardBody({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={`px-6 py-5 ${className}`}>{children}</div>;
}

// =============================================================================
// Alert
// =============================================================================

type AlertTone = "info" | "success" | "warning" | "error";

const ALERT_STYLES: Record<
  AlertTone,
  { container: string; icon: React.ReactNode }
> = {
  info: {
    container: "border-sky-200 bg-sky-50 text-sky-900",
    icon: <Info className="h-5 w-5 shrink-0 text-sky-600" />,
  },
  success: {
    container: "border-emerald-200 bg-emerald-50 text-emerald-900",
    icon: <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />,
  },
  warning: {
    container: "border-amber-200 bg-amber-50 text-amber-900",
    icon: <AlertCircle className="h-5 w-5 shrink-0 text-amber-600" />,
  },
  error: {
    container: "border-rose-200 bg-rose-50 text-rose-900",
    icon: <XCircle className="h-5 w-5 shrink-0 text-rose-600" />,
  },
};

export function Alert({
  tone = "info",
  title,
  children,
  className = "",
}: {
  tone?: AlertTone;
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const style = ALERT_STYLES[tone];
  return (
    <div
      className={`flex items-start gap-3 rounded-xl border p-4 text-sm ${style.container} ${className}`}
    >
      {style.icon}
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        <div className={title ? "mt-1" : ""}>{children}</div>
      </div>
    </div>
  );
}

// =============================================================================
// Form Fields
// =============================================================================

export interface FormFieldProps {
  label: string;
  htmlFor?: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}

export function FormField({
  label,
  htmlFor,
  hint,
  required,
  children,
}: FormFieldProps) {
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={htmlFor}
        className="block text-sm font-medium text-slate-700"
      >
        {label}
        {required && <span className="ml-1 text-rose-500">*</span>}
      </label>
      {children}
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export const INPUT_CLASSNAME =
  "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-100 disabled:text-slate-500";
