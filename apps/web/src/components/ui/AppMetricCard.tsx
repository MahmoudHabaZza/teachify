"use client";

import { TrendingUp, TrendingDown, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { Skeleton } from "./Skeleton";
import { formatNumber } from "@/lib/format";

interface AppMetricCardProps {
  title: string;
  value: number;
  prefix?: string;
  suffix?: string;
  icon: LucideIcon;
  trend?: {
    value: number;
    positive: boolean;
  };
  color?: "primary" | "success" | "warning" | "destructive" | "info";
  loading?: boolean;
  delay?: number;
  className?: string;
}

const colorConfig = {
  primary: {
    gradient: "from-primary/20 via-primary/10 to-transparent",
    icon: "bg-primary/10 text-primary",
    border: "hover:border-primary/30",
    accent: "bg-primary",
  },
  success: {
    gradient: "from-studio-success/20 via-studio-success/10 to-transparent",
    icon: "bg-studio-success/10 text-studio-success",
    border: "hover:border-studio-success/30",
    accent: "bg-studio-success",
  },
  warning: {
    gradient: "from-studio-warning/20 via-studio-warning/10 to-transparent",
    icon: "bg-studio-warning/10 text-studio-warning",
    border: "hover:border-studio-warning/30",
    accent: "bg-studio-warning",
  },
  destructive: {
    gradient: "from-studio-danger/20 via-studio-danger/10 to-transparent",
    icon: "bg-studio-danger/10 text-studio-danger",
    border: "hover:border-studio-danger/30",
    accent: "bg-studio-danger",
  },
  info: {
    gradient: "from-studio-accent/20 via-studio-accent/10 to-transparent",
    icon: "bg-studio-accent/10 text-studio-accent",
    border: "hover:border-studio-accent/30",
    accent: "bg-studio-accent",
  },
};

function MetricNumber({ value, prefix, suffix }: { value: number; prefix?: string; suffix?: string }) {
  return (
    <span className="animate-count-up tabular-nums">
      {prefix}{formatNumber(value)}{suffix}
    </span>
  );
}

function AppMetricCard({
  title,
  value,
  prefix,
  suffix,
  icon: Icon,
  trend,
  color = "primary",
  loading,
  className,
}: AppMetricCardProps) {
  const colors = colorConfig[color];

  if (loading) {
    return (
      <div className={cn("rounded-xl border bg-card p-5 shadow-sm", className)}>
        <Skeleton className="mb-3 h-10 w-10 rounded-lg" />
        <Skeleton className="mb-1 h-4 w-24" />
        <Skeleton className="h-8 w-32" />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "group relative overflow-hidden rounded-xl border bg-card p-5 shadow-sm card-hover",
        colors.border,
        className,
      )}
    >
      <div
        className={cn(
          "absolute inset-0 bg-gradient-to-br opacity-0 transition-opacity duration-300 group-hover:opacity-100",
          colors.gradient,
        )}
      />
      <div className={cn("absolute end-0 top-0 h-1 w-full rounded-t-xl", colors.accent)} />
      <div className="relative z-10">
        <div className="mb-3 flex items-center justify-between">
          <div className={cn("flex h-10 w-10 items-center justify-center rounded-lg transition-transform duration-300 group-hover:scale-110", colors.icon)}>
            <Icon className="h-5 w-5" />
          </div>
          {trend && (
            <div
              className={cn(
                "flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
                trend.positive ? "bg-studio-success/10 text-studio-success" : "bg-studio-danger/10 text-studio-danger",
              )}
            >
              {trend.positive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
              {Math.abs(trend.value)}%
            </div>
          )}
        </div>
        <p className="text-sm font-medium text-muted-foreground">{title}</p>
        <p className="mt-1 text-2xl font-bold tracking-tight">
          <MetricNumber value={value} prefix={prefix} suffix={suffix} />
        </p>
      </div>
    </div>
  );
}

export { AppMetricCard, type AppMetricCardProps };
