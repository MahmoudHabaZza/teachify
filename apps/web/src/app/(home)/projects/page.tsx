import type { Metadata } from "next";
import Link from "next/link";
import { FolderKanban } from "lucide-react";
import { getLocale } from "next-intl/server";
import { getTenantSeoContext } from "@/lib/seo/tenant-context";
import { buildSeoMetadata } from "@/lib/seo/metadata";
import { canonicalUrl, getRequestOrigin } from "@/lib/seo/url";
import { routes } from "@/constants/routes";
import { projectServerService } from "@/features/projects/server-services";

export async function generateMetadata(): Promise<Metadata> {
  const [tenant, origin] = await Promise.all([getTenantSeoContext(), getRequestOrigin()]);
  return buildSeoMetadata({ title: "مشاريعنا", description: `تعرّف على المشاريع التي نفذها ${tenant?.name ?? "فريقنا"} والنتائج التي حققتها.`, canonical: canonicalUrl(origin, routes.publicProjects) }, tenant, origin, await getLocale());
}

export default async function ProjectsPage() {
  const tenant = await getTenantSeoContext();
  if (tenant?.feature_flags?.has_projects !== true) return <div className="mx-auto max-w-4xl px-5 py-24 text-center" dir="rtl"><h1 className="text-3xl font-black">الصفحة غير متاحة</h1><p className="mt-3 text-muted-foreground">معرض المشاريع غير مفعّل لهذا الموقع.</p><Link href={routes.home} className="mt-6 inline-flex rounded-xl bg-primary px-5 py-3 font-bold text-primary-foreground">العودة للرئيسية</Link></div>;
  const projects = await projectServerService.getPublicProjects();
  return <main dir="rtl" className="min-h-[70vh] bg-muted/20"><header className="border-b bg-background px-5 py-14 text-center sm:py-20"><span className="inline-flex items-center gap-2 rounded-full border bg-muted px-4 py-2 text-sm font-bold text-primary"><FolderKanban className="h-4 w-4" /> معرض الأعمال</span><h1 className="mt-5 text-4xl font-black sm:text-5xl">مشاريع {tenant.name}</h1><p className="mx-auto mt-4 max-w-2xl leading-8 text-muted-foreground">اكتشف قصص المشاريع من الفكرة إلى الإنجاز، وتعرّف على الحلول والنتائج التي صنعناها.</p></header><div className="mx-auto max-w-7xl px-5 py-10 sm:px-6 sm:py-14 lg:px-8">{projects.length === 0 ? <div className="rounded-3xl border border-dashed bg-background p-16 text-center"><FolderKanban className="mx-auto h-10 w-10 text-muted-foreground" /><p className="mt-4 font-bold">نعمل على إضافة مشاريعنا قريباً</p><p className="mt-2 text-sm text-muted-foreground">تابعنا للاطلاع على أحدث أعمالنا.</p></div> : <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{projects.map((project) => <Link key={project.id} href={`${routes.publicProjects}/${project.slug}`} className="group overflow-hidden rounded-3xl border bg-background transition hover:-translate-y-1 hover:shadow-xl"><div className="aspect-[16/10] overflow-hidden bg-muted">{project.cover_image ? <img src={project.cover_image} alt={project.title} loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" /> : <div className="flex h-full items-center justify-center"><FolderKanban className="h-12 w-12 text-primary/50" /></div>}</div><div className="p-5"><h2 className="text-xl font-bold group-hover:text-primary">{project.title}</h2>{project.client_name && <p className="mt-1 text-xs text-muted-foreground">{project.client_name}</p>}<p className="mt-3 line-clamp-3 text-sm leading-7 text-muted-foreground">{project.summary || project.description}</p><span className="mt-4 inline-flex text-sm font-bold text-primary">اكتشف المشروع ←</span></div></Link>)}</div>}</div></main>;
}
