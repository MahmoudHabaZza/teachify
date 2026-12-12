export const PERMISSION_MODULE_LABELS: Record<string, string> = {
  tenant: "إدارة المنصة",
  education_features: "الميزات التعليمية",
  users: "المستخدمون",
  roles: "الأدوار",
  permissions: "الصلاحيات",
  categories: "التصنيفات",
  courses: "الكورسات",
  enrollments: "الاشتراكات",
  certificates: "الشهادات",
  analytics: "التحليلات",
  modules: "وحدات الكورس",
  sections: "الأقسام",
  lessons: "الدروس",
  questions: "الأسئلة",
  exams: "الاختبارات",
  banks: "بنوك الأسئلة",
  "question-categories": "تصنيفات الأسئلة",
  news: "الأخبار",
  stages: "المراحل الدراسية",
  subjects: "المواد الدراسية",
  media: "مكتبة الوسائط",
  "recharge-codes": "أكواد الشحن",
  "payment-gateway": "بوابة الدفع",
  seo: "تحسين محركات البحث",
  blog: "المدونة",
  services: "الخدمات",
  "activity-log": "سجل النشاط",
  "audit-log": "سجل التدقيق",
};

const ACTION_LABELS: Record<string, string> = {
  view: "عرض",
  create: "إنشاء",
  update: "تعديل",
  delete: "حذف",
  publish: "نشر",
  archive: "أرشفة",
  restore: "استعادة",
  feature: "تمييز",
  activate: "تفعيل",
  reorder: "ترتيب",
  invite: "دعوة",
  manage: "إدارة",
  assign: "تعيين",
  assign_instructors: "تعيين المدرّبين",
  manage_settings: "إدارة الإعدادات",
  download: "تنزيل",
  upload: "رفع",
};

export function permissionModuleLabel(slug: string): string {
  const module = slug.split(".")[0] ?? slug;
  return PERMISSION_MODULE_LABELS[module] ?? module.replaceAll("-", " ");
}

export function permissionLabel(slug: string): string {
  const [, action = "manage"] = slug.split(".");
  const actionLabel = ACTION_LABELS[action] ?? action.replaceAll("_", " ");
  return `${actionLabel} ${permissionModuleLabel(slug)}`;
}