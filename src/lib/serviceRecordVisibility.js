function parseCompletedAtMs(value) {
  if (value == null || value === "") return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.getTime();
  }
  const s = String(value).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (m) {
    const y = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10);
    const d = parseInt(m[3], 10);
    const h = parseInt(m[4], 10);
    const mi = parseInt(m[5], 10);
    const sec = parseInt(m[6] ?? "0", 10);
    // Values are stored as IST wall clock (see getISTDateTimeString).
    return Date.UTC(y, mo - 1, d, h, mi, sec) - 5.5 * 60 * 60 * 1000;
  }
  const parsed = Date.parse(s);
  return Number.isNaN(parsed) ? null : parsed;
}

function isDbTruthy(value) {
  return value === true || value === 1 || value === "1";
}

/** Hide COMPLETED records from engineer lists as soon as status is COMPLETED. */
export function shouldShowServiceRecord(record) {
  const status = String(record?.status || "").trim().toUpperCase();
  if (status === "COMPLETED") return false;

  // PLANNED job with a completed installation report should not appear in engineer lists
  if (
    status === "PLANNED" &&
    isDbTruthy(record?.has_completed_installation_report)
  ) {
    return false;
  }

  return true;
}

export { parseCompletedAtMs };