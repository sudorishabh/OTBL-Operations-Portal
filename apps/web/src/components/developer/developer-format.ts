import { format } from "date-fns";

// A size in bytes as it reads best: 512 B, 3.4 MB, 1.2 GB.
export const formatBytes = (bytes: number) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const power = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / 1024 ** power;
  return `${value >= 10 || power === 0 ? Math.round(value) : value.toFixed(1)} ${units[power]}`;
};

// A length of time in seconds as days, hours and minutes.
export const formatDuration = (seconds: number) => {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${Math.max(minutes, 0)}m`;
};

export const formatCount = (value: number) => value.toLocaleString("en-IN");

export const formatWhen = (value: string | Date | null | undefined) =>
  value ? format(new Date(value), "d MMM yyyy, h:mm a") : "—";

// A stored value as one line of text for a table cell.
export const cellText = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};

// Saves text as a file in the browser's downloads.
export const downloadFile = (name: string, text: string, type: string) => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

// Rows as CSV, quoting every value that needs it.
export const toCsv = (columns: string[], rows: Record<string, unknown>[]) => {
  const quote = (value: unknown) => {
    const text = cellText(value);
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [
    columns.map(quote).join(","),
    ...rows.map((row) => columns.map((column) => quote(row[column])).join(",")),
  ].join("\n");
};

// Today's date and time for a file name: 2026-12-03_1430.
export const fileStamp = () => format(new Date(), "yyyy-MM-dd_HHmm");
