export interface ProjectTeamMember { name: string; role: string | null }

export interface ProjectRecord {
  id: number;
  title: string;
  slug: string;
  summary: string | null;
  description: string | null;
  cover_image: string | null;
  gallery_images: string[];
  achievements: string[];
  technologies: string[];
  team_members: ProjectTeamMember[];
  client_name: string | null;
  author_name: string | null;
  created_by_name: string | null;
  project_url: string | null;
  completed_at: string | null;
  is_published: boolean;
  sort_order: number;
  created_at?: string;
}

export type ProjectPayload = Omit<ProjectRecord, "id" | "created_by_name" | "created_at">;
