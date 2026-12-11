"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { MouseEvent } from "react";
import { Ellipsis } from "lucide-react";

import { cn } from "@/lib/cn";
import { useMobileNavLinks, type PublicNavLink } from "@/components/home/usePublicNavLinks";
import {
  AppDropdownMenu,
  AppDropdownMenuContent,
  AppDropdownMenuItem,
  AppDropdownMenuLabel,
  AppDropdownMenuSeparator,
  AppDropdownMenuTrigger,
} from "@/components/ui/AppDropdown";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Compact navigation strip for phones and tablets (< lg).
 *
 * Keep the most-used destinations visible in a fixed-height grid. Less common
 * and feature-flagged links stay one tap away in the More menu, so the strip
 * never grows or turns into a horizontal scroll area on phones.
 */
export function MobileSecondaryNav() {
  const pathname = usePathname();
  const reduced = prefersReducedMotion();
  const navLinks = useMobileNavLinks();
  const preferredHrefs = ["/", "/courses", "/services", "/projects"];
  const primaryLinks = preferredHrefs
    .map((href) => navLinks.find((link) => link.href === href))
    .filter((link): link is PublicNavLink => Boolean(link))
    .slice(0, 3);
  for (const link of navLinks) {
    if (primaryLinks.length >= 3) break;
    if (!primaryLinks.some((primary) => primary.href === link.href)) primaryLinks.push(link);
  }
  const moreLinks = navLinks.filter(
    (link) => !primaryLinks.some((primary) => primary.href === link.href),
  );

  const isLinkActive = (link: PublicNavLink) => link.href === "/"
    ? pathname === "/"
    : pathname === link.href || pathname.startsWith(`${link.href}/`);

  const handleNavClick = (link: PublicNavLink) => (event: MouseEvent<HTMLAnchorElement>) => {
    const targetId = link.scrollTarget;
    if (!targetId || pathname !== "/") return;

    event.preventDefault();
    const scrollToSection = () => {
      const element = document.getElementById(targetId);
      if (!element) return false;
      element.scrollIntoView({
        behavior: reduced ? "auto" : "smooth",
        block: "start",
      });
      return true;
    };

    if (!scrollToSection()) {
      let attempts = 0;
      const timer = window.setInterval(() => {
        attempts += 1;
        if (scrollToSection() || attempts >= 5) window.clearInterval(timer);
      }, 120);
    }
  };

  return (
    <div className="px-2 pb-2 pt-1 lg:hidden">
      <nav
        aria-label="التصفح"
        className="grid h-[68px] w-full min-w-0 grid-cols-4 items-stretch gap-1 overflow-hidden rounded-2xl border border-border/70 bg-background/90 p-1 shadow-[0_10px_30px_-20px_rgba(0,0,0,0.5)] backdrop-blur-xl"
      >
        {primaryLinks.map((link) => {
          const isActive = isLinkActive(link);
          const Icon = link.icon;

          return (
            <Link
              key={link.href}
              href={link.href}
              onClick={handleNavClick(link)}
              aria-label={link.label}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "group relative flex min-h-0 min-w-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-xl px-1 py-1 text-center transition-colors duration-200 active:scale-[0.97]",
                isActive
                  ? "bg-[var(--brand-primary)] text-[var(--brand-primary-contrast)] shadow-sm"
                  : "text-foreground/65 hover:bg-foreground/[0.06] hover:text-foreground",
              )}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-3 bottom-0.5 h-0.5 rounded-full bg-[var(--brand-secondary)]"
                />
              )}
              <span
                className={cn(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition-transform duration-200 group-hover:scale-105",
                  isActive ? "bg-white/15" : "bg-foreground/[0.04]",
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="line-clamp-2 w-full text-[10px] font-medium leading-tight sm:text-[11px]">
                {link.label}
              </span>
            </Link>
          );
        })}
        {moreLinks.length > 0 && (
          <AppDropdownMenu>
            <AppDropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="المزيد من الصفحات"
                className={cn(
                  "group relative flex min-h-0 min-w-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-xl px-1 py-1 text-center transition-colors duration-200 active:scale-[0.97]",
                  moreLinks.some(isLinkActive)
                    ? "bg-[var(--brand-primary)] text-[var(--brand-primary-contrast)] shadow-sm"
                    : "text-foreground/65 hover:bg-foreground/[0.06] hover:text-foreground",
                )}
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-foreground/[0.04]">
                  <Ellipsis className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="w-full truncate text-[10px] font-medium leading-tight sm:text-[11px]">المزيد</span>
              </button>
            </AppDropdownMenuTrigger>
            <AppDropdownMenuContent
              align="end"
              side="top"
              sideOffset={8}
              className="max-h-[min(70vh,28rem)] w-[min(88vw,22rem)] overflow-y-auto rounded-2xl p-2"
            >
              <AppDropdownMenuLabel className="px-3 py-2 text-xs text-muted-foreground">كل الصفحات</AppDropdownMenuLabel>
              <AppDropdownMenuSeparator />
              {moreLinks.map((link) => {
                const Icon = link.icon;
                const active = isLinkActive(link);
                return (
                  <AppDropdownMenuItem key={link.href} asChild className="min-h-11 rounded-xl px-3">
                    <Link
                      href={link.href}
                      onClick={handleNavClick(link)}
                      aria-current={active ? "page" : undefined}
                      className={cn("flex items-center gap-3", active && "font-semibold text-[var(--brand-primary)]")}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 truncate">{link.label}</span>
                    </Link>
                  </AppDropdownMenuItem>
                );
              })}
            </AppDropdownMenuContent>
          </AppDropdownMenu>
        )}
      </nav>
    </div>
  );
}
