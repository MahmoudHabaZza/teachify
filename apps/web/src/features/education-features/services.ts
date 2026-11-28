import api from "@/services/api/axios";
import type { EducationFeatureFlags } from "./types";

export const educationFeaturesService = {
  async get(): Promise<EducationFeatureFlags> {
    const { data } = await api.get("/education-features");
    return data.flags as EducationFeatureFlags;
  },

  async update(flags: Partial<EducationFeatureFlags>): Promise<EducationFeatureFlags> {
    const { data } = await api.put("/education-features", flags);
    return data.flags as EducationFeatureFlags;
  },
};
