"use client";

import { useMemo, type ElementType } from "react";
import {
  BookOpen,
  BriefcaseBusiness,
  Home,
  Layers,
  Newspaper,
  Sparkles,
  Users,
} from "lucide-react";

import { routes } from "@/constants/routes";
import { getAboutIcon } from "@/features/about-page/icons";
import { usePublicAboutPage } from "@/features/about-page/hooks";
import { DEFAULT_ABOUT_PAGE } from "@/features/about-page/types";
import { useActiveTenant } from "@/hooks/useActiveTenant";

export type PublicNavLink = {
  label: string;
  href: string;
  icon: ElementType;
  scrollTarget?: string;
};

const baseNavLinks: PublicNavLink[] = [
  { label: "الرئيسية", href: "/", icon: Home },
  { label: "المستويات التعليمية", href: "/#educational-stages", icon: Layers, scrollTarget: "educational-stages" },
  { label: "الكورسات", href: "/courses", icon: BookOpen },
];

/**
 * The mobile dock has always shown these six entries. Keep them as a floor so
 * a responsive fix never removes an item a tenant user is used to seeing, even
 * if an optional flag (about page / instructors) is turned off.
 */
const mobileBaseNavLinks: PublicNavLink[] = [
  { label: "الرئيسية", href: "/", icon: Home },
  { label: "من نحن", href: routes.publicAbout, icon: Sparkles },
  ...baseNavLinks.slice(1),
  { label: "المدربون", href: "/instructors", icon: Users },
  { label: "المدونة", href: "/blog", icon: Newspaper },
];

/**
 * Single source of truth for the tenant storefront navigation.
 * Both the desktop navbar and the mobile dock consume it so feature-flagged
 * items (services, instructors, about page) are never missing on small screens.
 */
export function usePublicNavLinks(): PublicNavLink[] {
  const { tenant } = useActiveTenant();
  const { data: aboutPage } = usePublicAboutPage();
  const aboutNav = aboutPage?.enabled ? aboutPage : DEFAULT_ABOUT_PAGE;

  const hasServices = tenant?.feature_flags?.has_services ?? false;
  const hasProjects = tenant?.feature_flags?.has_projects === true;
  const hasInstructors = tenant?.slug !== "geo-top"
    && (tenant?.feature_flags?.has_instructors ?? false);
  const hasEducationalStages = tenant?.feature_flags?.has_educational_stages !== false;

  return useMemo(
    () => [
      ...baseNavLinks.filter((link) => hasEducationalStages || link.scrollTarget !== "educational-stages"),
      ...(hasServices
        ? [{ label: "الخدمات", href: routes.publicServices, icon: BriefcaseBusiness }]
        : []),
      ...(hasProjects
        ? [{ label: "المشاريع", href: routes.publicProjects, icon: BriefcaseBusiness }]
        : []),
      { label: "المدونة", href: "/blog", icon: Newspaper },
      ...(hasInstructors
        ? [{ label: "المدربون", href: "/instructors", icon: Users }]
        : []),
      { label: aboutNav.navLabel, href: routes.publicAbout, icon: getAboutIcon(aboutNav.navIcon) },
    ],
    [hasServices, hasProjects, hasInstructors, hasEducationalStages, aboutPage],
  );
}

/**
 * Mobile-safe list: every item the dock already had, plus any feature-flagged
 * desktop item that is not there yet. Desktop metadata wins for shared hrefs
 * so custom about-page labels/icons stay in sync.
 */
export function useMobileNavLinks(): PublicNavLink[] {
  const desktopLinks = usePublicNavLinks();

  return useMemo(() => {
    const links = new Map(
      mobileBaseNavLinks
        .filter((link) => desktopLinks.some((desktopLink) => desktopLink.href === link.href))
        .map((link) => [link.href, link]),
    );
    for (const link of desktopLinks) links.set(link.href, link);
    return Array.from(links.values());
  }, [desktopLinks]);
}
