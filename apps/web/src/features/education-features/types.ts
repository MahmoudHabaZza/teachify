export interface EducationFeatureFlags {
  has_educational_stages: boolean;
  has_educational_subjects: boolean;
}

export type EducationFeatureKey = keyof EducationFeatureFlags;
