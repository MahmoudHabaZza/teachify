import { CATALOG_QUERY_KEY } from "./constants";
import type { CatalogFilters } from "./types";

export const catalogKeys = {
  courses: (filters: CatalogFilters, page: number) =>
    [CATALOG_QUERY_KEY, "courses", filters, page] as const,
};
