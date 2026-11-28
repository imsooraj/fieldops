const dateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" });
const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" });

export const formatDateTime = (value?: string | null) =>
  value ? dateTime.format(new Date(value)) : "—";

export const formatDate = (value?: string | null) => (value ? date.format(new Date(value)) : "—");

// "IN_PROGRESS" -> "In progress"
export function formatLabel(value?: string | null): string {
  if (!value) return "—";
  const text = value.replaceAll("_", " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// <input type="datetime-local"> works in local time without a zone suffix.
export function toLocalInput(value?: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
