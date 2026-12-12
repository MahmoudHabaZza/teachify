"use client";

import { StudentsWorkspace } from "@/features/students/components/StudentsWorkspace";
import { useInstructorAuth } from "@/features/instructors/InstructorAuthProvider";

export default function InstructorStudentsPage() {
  const { accessToken } = useInstructorAuth();
  return <StudentsWorkspace instructorToken={accessToken} />;
}
