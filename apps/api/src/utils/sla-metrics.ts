export interface SlaRecord {
  createdAt: Date;
  resolutionDueAt: Date | null;
  resolvedAt: Date | null;
}

export function isSlaBreached(record: SlaRecord, now = new Date()): boolean {
  if (!record.resolutionDueAt) return false;

  return (record.resolvedAt ?? now) > record.resolutionDueAt;
}

// Monday 00:00 UTC of the record's week.
export function weekStart(date: Date): string {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));

  return day.toISOString().slice(0, 10);
}

export function slaTrend(records: SlaRecord[], now = new Date()) {
  const weeks = new Map<string, { total: number; breached: number }>();

  for (const record of records) {
    if (!record.resolutionDueAt) continue;

    const key = weekStart(record.createdAt);
    const bucket = weeks.get(key) ?? { total: 0, breached: 0 };
    bucket.total += 1;
    if (isSlaBreached(record, now)) bucket.breached += 1;
    weeks.set(key, bucket);
  }

  return [...weeks.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week, { total, breached }]) => ({
      week,
      total,
      breached,
      compliancePercent: Math.round(((total - breached) / total) * 100),
    }));
}
