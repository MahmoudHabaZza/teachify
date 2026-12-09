"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import type { StaffPermission } from "../api";
import { permissionLabel, permissionModuleLabel } from "../permission-labels";

interface PermissionMatrixProps {
  modules: Record<string, StaffPermission[]>;
  selectedSlugs: string[];
  onChange: (permissions: string[]) => void;
  disabled?: boolean;
  title?: string;
}

export function PermissionMatrix({
  modules,
  selectedSlugs,
  onChange,
  disabled = false,
  title = "الصلاحيات حسب المجال",
}: PermissionMatrixProps) {
  const [search, setSearch] = useState("");
  const [expandedModules, setExpandedModules] = useState<string[]>([]);
  const selected = useMemo(() => new Set(selectedSlugs), [selectedSlugs]);
  const filteredModules = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("ar");

    return Object.entries(modules)
      .map(([module, permissions]) => ({
        module,
        permissions: permissions.filter((permission) =>
          !needle ||
          permission.slug.toLocaleLowerCase("ar").includes(needle) ||
          permissionLabel(permission.slug).toLocaleLowerCase("ar").includes(needle),
        ),
      }))
      .filter(({ permissions }) => permissions.length > 0);
  }, [modules, search]);

  const togglePermission = (slug: string) => {
    const next = new Set(selected);
    if (next.has(slug)) next.delete(slug);
    else next.add(slug);
    onChange([...next]);
  };

  const toggleModule = (permissions: StaffPermission[]) => {
    const visibleSlugs = permissions.map(({ slug }) => slug);
    const allSelected = visibleSlugs.every((slug) => selected.has(slug));
    const next = new Set(selected);
    visibleSlugs.forEach((slug) => (allSelected ? next.delete(slug) : next.add(slug)));
    onChange([...next]);
  };

  const toggleExpanded = (module: string) => {
    setExpandedModules((current) => current.includes(module)
      ? current.filter((item) => item !== module)
      : [...current, module]);
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h3 className="text-sm font-bold text-foreground">{title}</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            اختر الإجراءات المتاحة بدقة؛ القائمة مصدرها صلاحيات المنصة الفعلية.
          </p>
        </div>
        <label className="relative block w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="ابحث عن صلاحية أو مجال"
            className="h-10 w-full rounded-xl border border-border bg-background ps-3 pe-9 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/10"
          />
        </label>
      </div>

      {filteredModules.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
          لا توجد صلاحيات تطابق البحث.
        </div>
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {filteredModules.map(({ module, permissions }) => {
            const checkedCount = permissions.filter(({ slug }) => selected.has(slug)).length;
            const expanded = expandedModules.includes(module) || search.length > 0;
            const allSelected = checkedCount === permissions.length;

            return (
              <div key={module} className="overflow-hidden rounded-2xl border border-border/80 bg-card">
                <div className="flex items-center justify-between gap-3 bg-muted/35 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleExpanded(module)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-start"
                    aria-expanded={expanded}
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`} />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold">{permissionModuleLabel(`${module}.view`)}</span>
                      <span className="mt-0.5 block text-[11px] text-muted-foreground">
                        {checkedCount} من {permissions.length} محددة
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => toggleModule(permissions)}
                    className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-primary transition hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {allSelected ? "إلغاء الكل" : "تحديد الكل"}
                  </button>
                </div>

                {expanded && (
                  <div className="grid gap-1 p-3 sm:grid-cols-2">
                    {permissions.map((permission) => {
                      const checked = selected.has(permission.slug);

                      return (
                        <label
                          key={permission.slug}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-xl px-2.5 py-2 transition ${checked ? "bg-primary/5" : "hover:bg-muted/60"} ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
                        >
                          <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${checked ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background"}`}>
                            {checked && <Check className="h-3 w-3" />}
                          </span>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            onChange={() => togglePermission(permission.slug)}
                            className="sr-only"
                          />
                          <span className="min-w-0">
                            <span className="block text-xs font-medium text-foreground">{permissionLabel(permission.slug)}</span>
                            {permission.description && (
                              <span className="mt-0.5 block text-[10px] leading-4 text-muted-foreground">{permission.description}</span>
                            )}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}