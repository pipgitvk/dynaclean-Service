export const ENGINEER_SERVICE_STATUS_OPTIONS = [
  { value: "PENDING UPDATE", label: "Pending update" },
  { value: "ACCEPTED REQUEST", label: "Accepted request" },
  { value: "RESCHEDULE REQUEST", label: "Reschedule request" },
];

const ALLOWED = new Set(
  ENGINEER_SERVICE_STATUS_OPTIONS.map((o) => o.value),
);

export const DEFAULT_ENGINEER_SERVICE_STATUS = "PENDING UPDATE";

export function normalizeEngineerServiceStatus(value) {
  let s = String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
  if (s === "ACCEPTED") s = "ACCEPTED REQUEST";
  if (ALLOWED.has(s)) return s;
  return DEFAULT_ENGINEER_SERVICE_STATUS;
}

export function isAllowedEngineerServiceStatus(value) {
  return ALLOWED.has(normalizeEngineerServiceStatus(value));
}

export function engineerServiceStatusLabel(value) {
  const norm = normalizeEngineerServiceStatus(value);
  return (
    ENGINEER_SERVICE_STATUS_OPTIONS.find((o) => o.value === norm)?.label ??
    norm
  );
}

/** `service_engineer_status` column: 1 if accepted, else 0. */
export function serviceEngineerStatusFlag(engineerStatus) {
  return normalizeEngineerServiceStatus(engineerStatus) === "ACCEPTED REQUEST"
    ? 1
    : 0;
}

export function isEngineerReportFillAllowed(record) {
  if (Number(record?.service_engineer_status) === 1) return true;
  return (
    normalizeEngineerServiceStatus(record?.engineer_status) ===
    "ACCEPTED REQUEST"
  );
}

/** Planned list / engineer UI: prefer newest incomplete_service_reports row. */
export function hasLatestIncompleteEngineerStatus(row) {
  const latest = row?.latest_incomplete_engineer_status;
  return latest != null && String(latest).trim() !== "";
}

export function resolveEngineerStatusFromIncomplete(row) {
  const latest = row?.latest_incomplete_engineer_status;
  if (latest != null && String(latest).trim() !== "") {
    return normalizeEngineerServiceStatus(latest);
  }
  return normalizeEngineerServiceStatus(row?.engineer_status);
}

/** Planned list: no incomplete log → Pending update (e.g. admin deleted reschedule rows). */
export function resolveEngineerStatusForPlannedList(row) {
  if (hasLatestIncompleteEngineerStatus(row)) {
    return normalizeEngineerServiceStatus(row.latest_incomplete_engineer_status);
  }
  return DEFAULT_ENGINEER_SERVICE_STATUS;
}

export function resolveServiceEngineerStatusFromIncomplete(row) {
  const latest = row?.latest_incomplete_service_engineer_status;
  if (latest != null && String(latest).trim() !== "") {
    return Number(latest) === 1 ? 1 : 0;
  }
  if (Number(row?.service_engineer_status) === 1) return 1;
  return serviceEngineerStatusFlag(row?.engineer_status);
}

export function resolveServiceEngineerStatusForPlannedList(row) {
  const latest = row?.latest_incomplete_service_engineer_status;
  if (latest != null && String(latest).trim() !== "") {
    return Number(latest) === 1 ? 1 : 0;
  }
  return 0;
}