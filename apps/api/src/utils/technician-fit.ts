interface Profile {
  skills: string[];
  workDays: number[];
  isAvailable: boolean;
}

// Advisory checks shown to the dispatcher; they never block an assignment.
export function technicianFitWarnings(
  profile: Profile | null,
  requiredSkills: string[],
  scheduledStart?: Date | null
): string[] {
  if (!profile) {
    return requiredSkills.length ? ["Technician has no skill profile"] : [];
  }

  const warnings: string[] = [];
  const held = new Set(profile.skills.map((skill) => skill.toLowerCase()));
  const missing = requiredSkills.filter((skill) => !held.has(skill.toLowerCase()));

  if (missing.length) warnings.push(`Missing skills: ${missing.join(", ")}`);
  if (!profile.isAvailable) warnings.push("Technician is marked unavailable");

  // ISO weekday: Monday = 1 ... Sunday = 7.
  if (scheduledStart && !profile.workDays.includes(scheduledStart.getDay() || 7)) {
    warnings.push("Scheduled outside the technician's working days");
  }

  return warnings;
}
