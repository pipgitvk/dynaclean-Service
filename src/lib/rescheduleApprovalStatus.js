import {
  engineerServiceStatusLabel,
  normalizeEngineerServiceStatus,
} from "@/lib/engineerServiceStatus";

export const RESCHEDULE_APPROVAL_APPROVED = "APPROVED";
export const RESCHEDULE_APPROVAL_REJECTED = "REJECTED";
export const REJECTED_RESCHEDULE_DISPLAY_LABEL = "Rejected reschedule";

export function normalizeRescheduleApprovalStatus(value) {
  const s = String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
  if (
    s === RESCHEDULE_APPROVAL_APPROVED ||
    s === "APPROVE" ||
    s === "APPROVED REQUEST"
  ) {
    return RESCHEDULE_APPROVAL_APPROVED;
  }
  if (
    s === RESCHEDULE_APPROVAL_REJECTED ||
    s === "REJECT" ||
    s === "REJECTED REQUEST" ||
    s === "REJECTED RESCHEDULE" ||
    s === "REJECTED RESCHEDULED"
  ) {
    return RESCHEDULE_APPROVAL_REJECTED;
  }
  return null;
}

export function isRescheduleApprovalGranted(value) {
  return (
    normalizeRescheduleApprovalStatus(value) === RESCHEDULE_APPROVAL_APPROVED
  );
}

/** Latest reschedule-request row has REJECTED approval (engineer_status may differ). */
export function isRejectedRescheduleRow(record) {
  return (
    normalizeRescheduleApprovalStatus(record?.reschedule_approval_status) ===
    RESCHEDULE_APPROVAL_REJECTED
  );
}

export function engineerStatusDisplayLabel(record) {
  if (isRejectedRescheduleRow(record)) {
    return REJECTED_RESCHEDULE_DISPLAY_LABEL;
  }
  return engineerServiceStatusLabel(record?.engineer_status);
}

export function engineerStatusOptionLabel(record, optionValue) {
  if (
    optionValue === "RESCHEDULE REQUEST" &&
    isRejectedRescheduleRow(record) &&
    normalizeEngineerServiceStatus(record?.engineer_status) ===
      "RESCHEDULE REQUEST"
  ) {
    return REJECTED_RESCHEDULE_DISPLAY_LABEL;
  }
  return engineerServiceStatusLabel(optionValue);
}