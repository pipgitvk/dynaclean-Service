import { isEngineerServiceReportsListRow } from "@/lib/engineerServiceReportsList";
import { normalizeEngineerServiceStatus } from "@/lib/engineerServiceStatus";
import {
  isRescheduleApprovalGranted,
  RESCHEDULE_APPROVAL_APPROVED,
  normalizeRescheduleApprovalStatus,
  RESCHEDULE_APPROVAL_REJECTED,
} from "@/lib/rescheduleApprovalStatus";
import { shouldShowServiceRecord } from "@/lib/serviceRecordVisibility";

/** Row exists in installation_reports for this service (report already filed). */
export function hasInstallationReportFilled(record) {
  const v = record?.has_installation_report;
  return v === 1 || v === true || v === "1";
}

/** Latest incomplete log is “requires the spares” — hide from planned engineer list. */
export function isRequiresSparesOnPlannedList(row) {
  const latestPending = String(row?.latest_incomplete_pending_status ?? "")
    .trim()
    .toUpperCase();
  if (latestPending === "REQUIRES THE SPARES") return true;
  const recordStatus = String(row?.status ?? "").trim().toUpperCase();
  return recordStatus === "REQUIRES THE SPARES";
}

/** Engineer planned Service Reports page list. */
export function shouldShowPlannedServiceReportRow(row) {
  if (!shouldShowServiceRecord(row)) return false;
  if (hasInstallationReportFilled(row)) return false;
  if (isRequiresSparesOnPlannedList(row)) return false;
  if (!isEngineerServiceReportsListRow(row)) return false;
  return true;
}

/** Dashboard “upcoming planned” count — PLANNED only, no filled installation report. */
/** Logged accept in incomplete_service_reports (admin delete → status editable again). */
export function hasIncompleteEngineerAcceptLog(record) {
  const v = record?.has_incomplete_accept_log;
  return v === 1 || v === true || v === "1";
}

/** Accepted stays locked only while an accept row still exists in incomplete_service_reports. */
export function isEngineerStatusLockedOnPlannedList(record) {
  if (!hasIncompleteEngineerAcceptLog(record)) return false;
  return (
    normalizeEngineerServiceStatus(record?.engineer_status) ===
    "ACCEPTED REQUEST"
  );
}

/** Reschedule locked only while approval is pending (NULL). Rejected → engineer may change status. */
export function isEngineerRescheduleLockedOnPlannedList(record) {
  if (
    normalizeEngineerServiceStatus(record?.engineer_status) !==
    "RESCHEDULE REQUEST"
  ) {
    return false;
  }
  const approval = normalizeRescheduleApprovalStatus(
    record?.reschedule_approval_status,
  );
  if (approval === RESCHEDULE_APPROVAL_REJECTED) return false;
  if (approval === RESCHEDULE_APPROVAL_APPROVED) return false;
  return true;
}

export function engineerRescheduleLockTitle(record) {
  const approval = normalizeRescheduleApprovalStatus(
    record?.reschedule_approval_status,
  );
  if (approval === RESCHEDULE_APPROVAL_REJECTED) {
    return "Reschedule rejected — status cannot be changed";
  }
  return "Reschedule pending approval — status cannot be changed";
}

export function shouldCountDashboardPlannedRow(row) {
  const status = String(row?.status ?? "").trim().toUpperCase();
  if (status !== "PLANNED") return false;
  if (!shouldShowServiceRecord(row)) return false;
  if (hasInstallationReportFilled(row)) return false;
  if (isRequiresSparesOnPlannedList(row)) return false;
  return true;
}