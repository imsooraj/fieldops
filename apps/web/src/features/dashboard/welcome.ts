import type { DashboardSummary } from "./types/dashboard";

export function greetingFor(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

// One plain sentence about what needs attention first.
export function attentionLine(summary: DashboardSummary | undefined, mine: boolean): string {
  if (!summary) return "Loading your day…";
  const { overdueCount, upcomingCount, pendingReviewCount } = summary;
  const parts: string[] = [];
  if (overdueCount > 0) parts.push(`${plural(overdueCount, "overdue job")}`);
  if (upcomingCount > 0) parts.push(`${plural(upcomingCount, "visit")} in the next 7 days`);
  if (!mine && pendingReviewCount > 0) parts.push(`${plural(pendingReviewCount, "report")} waiting for review`);
  if (parts.length === 0) return mine ? "Nothing needs your attention right now." : "Everything is on track.";
  return `You have ${parts.join(", ")}.`;
}
