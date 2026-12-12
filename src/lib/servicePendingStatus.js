export const PENDING_STATUS_OPTIONS = [
  { value: "PENDING", label: "Pending" },
  { value: "PENDING FOR SPARES", label: "Pending due to spares" },
  { value: "REQUIRES THE SPARES", label: "Requires the spares" },
  {
    value: "PENDING DUE TO LESS KNOWLEDGE",
    label: "Pending due to less knowledge",
  },
];

const ALLOWED = new Set(
  PENDING_STATUS_OPTIONS.map((o) => o.value).concat(["COMPLETED"]),
);

export function isSparesRelatedStatus(status) {
  const s = normalizeServiceSubmitStatus(status);
  return s === "PENDING FOR SPARES" || s === "REQUIRES THE SPARES";
}

export function normalizeServiceSubmitStatus(status) {
  return String(status || "").trim().toUpperCase();
}

export function isAllowedServiceSubmitStatus(status) {
  return ALLOWED.has(normalizeServiceSubmitStatus(status));
}

export function pendingStatusFromStored(storedStatus) {
  const s = normalizeServiceSubmitStatus(storedStatus);
  if (s === "COMPLETED") return "PENDING";
  if (PENDING_STATUS_OPTIONS.some((o) => o.value === s)) return s;
  return "PENDING";
}