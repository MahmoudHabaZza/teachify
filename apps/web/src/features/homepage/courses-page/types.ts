export type CoursesPageDesignId = "classic" | "top-filters";

export interface CoursesPageDesignMeta {
  id: CoursesPageDesignId;
  name: string;
  description: string;
}

export const COURSES_PAGE_DESIGNS = [
  {
    id: "classic",
    name: "التصميم الكلاسيكي",
    description:
      "عنوان الصفحة مع صورة وإحصائيات في الأعلى، وفلاتر التصفية في جانب الصفحة على الشاشات الكبيرة.",
  },
  {
    id: "top-filters",
    name: "الفلاتر العلوية",
    description:
      "بدون قسم العنوان العلوي، مع عرض فلاتر التصفية أفقياً أعلى قائمة الكورسات لتجربة أسرع وأكثر تركيزاً.",
  },
] as const satisfies readonly CoursesPageDesignMeta[];

export interface CoursesPageSettings {
  design: CoursesPageDesignId;
}

export const DEFAULT_COURSES_PAGE_SETTINGS: CoursesPageSettings = {
  design: "classic",
};

export function mergeCoursesPageSettings(
  saved?: Partial<CoursesPageSettings> | null,
): CoursesPageSettings {
  if (!saved || typeof saved !== "object") return { ...DEFAULT_COURSES_PAGE_SETTINGS };

  const design = COURSES_PAGE_DESIGNS.some((d) => d.id === saved.design)
    ? (saved.design as CoursesPageDesignId)
    : DEFAULT_COURSES_PAGE_SETTINGS.design;

  return { design };
}
