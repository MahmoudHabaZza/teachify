"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { usePublicCourse, usePublicCourseModules, useRelatedCourses, useEnrollmentCheck } from "../hooks";
import { CourseHero } from "./CourseHero";
import { CourseVideoPlayer } from "./CourseVideoPlayer";
import { CourseFilePanel } from "./CourseFilePanel";
import { CourseInformation } from "./CourseInformation";
import { LearningOutcomes } from "./LearningOutcomes";
import { CourseRequirements } from "./CourseRequirements";
import { CourseStats } from "./CourseStats";
import { InstructorCard } from "./InstructorCard";
import { CurriculumSection } from "./CurriculumSection";
import { SubscriptionCta } from "./SubscriptionCta";
import { RelatedCourses } from "./RelatedCourses";
import { PurchaseSidebar } from "./PurchaseSidebar";
import { MobilePurchaseBar } from "./MobilePurchaseBar";
import { LockedModal } from "./LockedModal";
import { PurchaseCourseModal } from "./PurchaseCourseModal";
import { Skeleton } from "@/components/ui/Skeleton";
import { useCurrentUser } from "@/hooks/useAuthStatus";
import { useActiveTenant } from "@/hooks/useActiveTenant";
import { AppDialog, AppDialogContent, AppDialogDescription, AppDialogFooter, AppDialogHeader, AppDialogTitle } from "@/components/ui/AppDialog";
import { useAuthStore } from "@/stores/auth.store";
import { useTenantStore } from "@/stores/tenant.store";
import { isFileLesson } from "../utils";
import type { PublicCourse, PublicCourseLesson } from "../types";

const PublicLoginCard = dynamic(
  () =>
    import("@/features/auth/components/PublicLoginCard").then(
      (m) => m.PublicLoginCard,
    ),
  { ssr: false },
);
const PublicRegisterCard = dynamic(
  () => import("@/features/auth/components/PublicRegisterCard").then((m) => m.PublicRegisterCard),
  { ssr: false },
);

interface Props {
  slug: string;
  initialCourse?: PublicCourse;
}

function CoursePageSkeleton() {
  return (
    <div className="min-h-screen bg-background">
      <Skeleton className="h-[520px] w-full sm:h-[600px]" />
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-12">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="space-y-4">
                <Skeleton className="h-9 w-2/3 sm:w-72" />
                <Skeleton className="h-24 w-full rounded-2xl" />
              </div>
            ))}
          </div>
          <div className="hidden lg:block">
            <Skeleton className="h-[520px] w-full rounded-3xl" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function PublicCoursePage({ slug, initialCourse }: Props) {
  const router = useRouter();
  const { isAuthenticated, isAuthResolved } = useCurrentUser();
  const { tenant } = useActiveTenant();
  const setAuthTokens = useAuthStore((state) => state.setTokens);
  const setAuthUser = useAuthStore((state) => state.setUser);
  const setTenantContext = useTenantStore((state) => state.setTenantContext);
  const [lockedModalOpen, setLockedModalOpen] = useState(false);
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [authPromptOpen, setAuthPromptOpen] = useState(false);
  const [enrollAfterLogin, setEnrollAfterLogin] = useState(false);
  const [activeLesson, setActiveLesson] = useState<PublicCourseLesson | null>(null);
  const playerRef = useRef<HTMLDivElement>(null);

  const { data: fetchedCourse, isLoading: courseLoading } = usePublicCourse(slug);
  const course = fetchedCourse ?? initialCourse;
  const { data: modules, isLoading: modulesLoading } = usePublicCourseModules(slug);
  const { data: relatedCourses } = useRelatedCourses(slug);
  const enrollmentQuery = useEnrollmentCheck(slug, isAuthResolved && isAuthenticated);
  const enrollment = enrollmentQuery.data;
  const enrollmentResolved = isAuthResolved && (!isAuthenticated || enrollmentQuery.isFetched);

  const isEnrolled = enrollment?.enrolled ?? false;

  const handleEnroll = useCallback(() => {
    if (isEnrolled) {
      return;
    }
    if (!isAuthenticated) {
      setEnrollAfterLogin(true);
      setAuthPromptOpen(true);
      return;
    }
    if (
      course?.pricingType !== "free"
      && tenant?.feature_flags?.has_wallet === false
      && tenant.feature_flags.has_regional_pricing === true
    ) {
      router.push(`/courses/${slug}/checkout`);
      return;
    }
    setPurchaseModalOpen(true);
  }, [course?.pricingType, isEnrolled, isAuthenticated, router, tenant, slug]);

  const handleLogin = useCallback(() => {
    setLoginOpen(true);
  }, []);

  // If the visitor authenticates through any login surface (navbar, register
  // card, or another tab), the course page login card must close.
  useEffect(() => {
    if (isAuthenticated) setLoginOpen(false);
  }, [isAuthenticated]);

  const handleLoginSuccess = useCallback(() => {
    setLoginOpen(false);
    if (enrollAfterLogin) {
      setEnrollAfterLogin(false);
      setPurchaseModalOpen(true);
    }
  }, [enrollAfterLogin]);

  const handleLockedClick = useCallback(() => {
    if (!isEnrolled) {
      setLockedModalOpen(true);
    }
  }, [isEnrolled]);

  const handlePlayLesson = useCallback((lesson: PublicCourseLesson) => {
    const type = lesson.lessonType;
    const isSession = type === "session" || type === "live" || type === "live_session" || !!lesson.courseSessionId;
    if (isSession) return;
    const isExternal = type === "external_link" || type === "external" || type === "link";
    if (isExternal) {
      const url = (lesson as any).externalUrl || lesson.shortDescription || (lesson as any).description;
      if (typeof url === "string" && /^https?:\/\//i.test(url.trim())) {
        window.open(url.trim(), "_blank", "noopener,noreferrer");
      }
      return;
    }
    setActiveLesson(lesson);
  }, []);

  const handleClosePlayer = useCallback(() => {
    setActiveLesson(null);
  }, []);

  useEffect(() => {
    if (activeLesson) {
      playerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [activeLesson]);

  const curriculumSection = modulesLoading ? (
    <div className="space-y-4">
      <Skeleton className="h-10 w-64" />
      {Array.from({ length: 3 }).map((_, i) => (
        <Skeleton key={i} className="h-20 w-full rounded-2xl" />
      ))}
    </div>
  ) : modules && modules.length > 0 ? (
    <CurriculumSection
      modules={modules}
      isEnrolled={isEnrolled}
      onLockedClick={handleLockedClick}
      onPlay={handlePlayLesson}
    />
  ) : null;

  if ((courseLoading && !initialCourse) || !course) {
    return <CoursePageSkeleton />;
  }

  if (!enrollmentResolved) {
    return <CoursePageSkeleton />;
  }

  return (
    <div className="min-h-screen bg-background">
      <CourseHero course={course} isEnrolled={isEnrolled} onEnroll={handleEnroll} onLogin={handleLogin} />

      {activeLesson && (
        <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8">
          <div ref={playerRef} className="scroll-mt-24 pt-12 sm:pt-14">
            {(() => {
              const t = activeLesson.lessonType;
              const isSession = t === "session" || t === "live" || t === "live_session" || !!activeLesson.courseSessionId;
              const isExternal = t === "external_link" || t === "external" || t === "link";
              if (isSession || isExternal) return null;
              return isFileLesson(activeLesson) ? (
                <CourseFilePanel
                  slug={slug}
                  lesson={activeLesson}
                  onClose={handleClosePlayer}
                />
              ) : (
                <CourseVideoPlayer
                  slug={slug}
                  lesson={activeLesson}
                  onClose={handleClosePlayer}
                />
              );
            })()}
          </div>
        </div>
      )}

      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-12">
          {/* Main content */}
          <div className="min-w-0 space-y-14">
            {isEnrolled && curriculumSection}

            <CourseInformation
              description={course.description}
              fullDescription={course.fullDescription}
              targetAudience={course.targetAudience}
              objectives={course.learningOutcomes}
            />

            {course.learningOutcomes.length > 0 && (
              <LearningOutcomes outcomes={course.learningOutcomes} />
            )}

            {course.requirements.length > 0 && (
              <CourseRequirements requirements={course.requirements} />
            )}

            <CourseStats course={course} modules={modules} />

            {course.instructor && <InstructorCard instructor={course.instructor} />}
            {course.instructors
              ?.filter((instructor) => instructor.id !== course.instructor?.id)
              .map((instructor) => (
                <InstructorCard key={instructor.id} instructor={instructor} />
              ))}

            {!isEnrolled && curriculumSection}

            {!isEnrolled && <SubscriptionCta onEnroll={handleEnroll} />}
          </div>

          {/* Sticky sidebar */}
          <aside className="hidden lg:block">
            <div className="sticky top-24">
              <PurchaseSidebar course={course} isEnrolled={isEnrolled} onEnroll={handleEnroll} />
            </div>
          </aside>
        </div>
      </div>

      {relatedCourses && relatedCourses.length > 0 && (
        <div className="border-t border-border/60 bg-muted/30">
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
            <RelatedCourses courses={relatedCourses} />
          </div>
        </div>
      )}

      <MobilePurchaseBar course={course} isEnrolled={isEnrolled} onEnroll={handleEnroll} />

      <LockedModal
        isOpen={lockedModalOpen}
        onClose={() => setLockedModalOpen(false)}
        onEnroll={handleEnroll}
        onLogin={handleLogin}
      />

      <PurchaseCourseModal
        open={purchaseModalOpen}
        onClose={() => setPurchaseModalOpen(false)}
        course={course}
        onAuthRequired={() => setAuthPromptOpen(true)}
      />

      <PublicLoginCard
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onSuccess={handleLoginSuccess}
      />
      <PublicRegisterCard
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        onSuccess={(response) => {
          setAuthTokens(response.access_token, response.refresh_token);
          setTenantContext({
            tenant: { ...response.tenant, feature_flags: response.feature_flags ?? null } as any,
            membership: response.membership as any,
            roles: response.roles as any,
            permissions: response.permissions as any,
            abilities: response.abilities as any,
            navigation: response.navigation as any,
          });
          setAuthUser(response.user as any);
          try {
            localStorage.setItem("public-register-state", JSON.stringify({
              name: response.user.name,
              token: response.access_token,
              refreshToken: response.refresh_token,
              avatar: response.user.avatar ?? null,
            }));
            window.dispatchEvent(new Event("public-auth-updated"));
          } catch {
            // Keep the authenticated session and dashboard redirect if storage is unavailable.
          }
          setRegisterOpen(false);
          handleLoginSuccess();
        }}
      />
      <AppDialog open={authPromptOpen} onOpenChange={setAuthPromptOpen}>
        <AppDialogContent className="max-w-md rounded-2xl">
          <AppDialogHeader className="text-center">
            <AppDialogTitle className="text-xl">سجّل دخولك للمتابعة</AppDialogTitle>
            <AppDialogDescription className="text-base leading-7">
              يُرجى تسجيل الدخول أو إنشاء حساب أولاً حتى تتمكن من الاشتراك في هذه الدورة.
            </AppDialogDescription>
          </AppDialogHeader>
          <AppDialogFooter className="flex-col-reverse gap-2 sm:flex-col sm:gap-2">
            <button type="button" className="w-full rounded-xl bg-[var(--brand-primary)] px-5 py-3 font-semibold text-white" onClick={() => { setAuthPromptOpen(false); setLoginOpen(true); }}>تسجيل الدخول</button>
            <button type="button" className="w-full rounded-xl border border-border px-5 py-3 font-semibold" onClick={() => { setAuthPromptOpen(false); setRegisterOpen(true); }}>إنشاء حساب جديد</button>
          </AppDialogFooter>
        </AppDialogContent>
      </AppDialog>
    </div>
  );
}
