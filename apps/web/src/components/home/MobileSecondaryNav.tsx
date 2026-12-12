"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { MouseEvent } from "react";

import { cn } from "@/lib/cn";
import { useMobileNavLinks, type PublicNavLink } from "@/components/home/usePublicNavLinks";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Compact navigation strip for phones and tablets (< lg).
 *
 * Keep every destination in one fixed-height row with its name under the icon.
 */
export function MobileSecondaryNav() {
  const pathname = usePathname();
  const reduced = prefersReducedMotion();
  const navLinks = useMobileNavLinks();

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
        className="grid h-[68px] w-full min-w-0 grid-flow-col auto-cols-fr grid-rows-1 items-stretch gap-px overflow-hidden rounded-2xl border border-border/70 bg-background/90 p-1 shadow-[0_10px_30px_-20px_rgba(0,0,0,0.5)] backdrop-blur-xl"
      >
        {navLinks.map((link) => {
          const isActive = isLinkActive(link);
          const Icon = link.icon;

          return (
            <Link
              key={link.href}
              href={link.href}
              onClick={handleNavClick(link)}
              aria-label={link.label}
              title={link.label}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "group relative grid h-full min-h-0 min-w-0 grid-rows-[22px_1fr] justify-items-center content-center gap-0.5 overflow-hidden rounded-xl px-0.5 py-1 text-center transition-colors duration-200 active:scale-[0.97]",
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
                  "flex h-5 w-5 items-center justify-center rounded-md transition-transform duration-200 group-hover:scale-105 sm:h-6 sm:w-6",
                  isActive ? "bg-white/15" : "bg-foreground/[0.04]",
                )}
              >
                <Icon className="h-4 w-4 sm:h-[18px] sm:w-[18px]" aria-hidden="true" />
              </span>
              <span className="block h-5 w-full self-center overflow-hidden text-center text-[8px] font-semibold leading-[10px] [overflow-wrap:anywhere] sm:text-[10px] sm:leading-3">
                {link.label}
              </span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
