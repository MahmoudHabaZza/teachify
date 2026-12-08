export interface CatalogCourse {
  id: string;
  title: string;
  slug: string;
  subtitle: string | null;
  shortDescription: string | null;
  thumbnail: string | null;
  coverImage: string | null;
  difficulty: string;
  language: string | null;
  duration: number | null;
  pricingType: string;
  price: number | null;
  currency: string | null;
  discountPrice: number | null;
  certificateEnabled: boolean;
  featured: boolean;
  instructor: {
    id: string;
    name: string | null;
    avatar: string | null;
    gender?: string | null;
  } | null;
  instructors: Array<{
    id: string;
    name: string | null;
    avatar: string | null;
    gender?: string | null;
    role: string;
  }>;
  category: { id: string; name: string; slug: string } | null;
  studentsCount: number;
  sectionsCount: number;
  lessonsCount: number;
  publishedAt: string | null;
  createdAt: string;
}

export interface CatalogTeacher {
  id: string;
  name: string;
  avatar: string | null;
  gender?: string | null;
  specialization: string | null;
  coursesCount: number;
}

export interface CatalogAggregates {
  coursesCount: number;
  teachersCount: number;
  teachers: CatalogTeacher[];
}

export interface CatalogCoursesResponse {
  data: CatalogCourse[];
  total: number;
  perPage: number;
  currentPage: number;
  lastPage: number;
  aggregates: CatalogAggregates;
}

export type CatalogPricingFilter = "all" | "free" | "paid";
export type CatalogSort =
  | "newest"
  | "popular"
  | "alphabetical"
  | "price_asc"
  | "price_desc";

export interface CatalogFilters {
  search?: string;
  teacherId?: string;
  pricing?: CatalogPricingFilter;
  sort?: CatalogSort;
  educationalStageId?: number | string;
}

export interface StudentEnrolledCourse {
  id: string;
  slug: string;
}
