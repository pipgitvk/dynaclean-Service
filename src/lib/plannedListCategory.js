import { isInstallationReportLayout } from "@/utils/reportLayout";

/** Planned list: Installation vs Complaint tabs/cards (not the same as raw DB typos). */
export function plannedListCategory(record) {
  const incompleteType = String(record?.incomplete_service_type ?? "")
    .trim()
    .toUpperCase();
  if (incompleteType === "COMPLAINT" || incompleteType === "INSTALLATION") {
    return incompleteType;
  }

  const type = String(record?.service_type ?? "")
    .trim()
    .toUpperCase();
  const summary = String(record?.complaint_summary ?? "").trim();

  if (type === "COMPLAINT") return "COMPLAINT";

  if (type === "INSTALLATION") {
    if (isInstallationReportLayout(summary)) return "INSTALLATION";
    if (summary) return "COMPLAINT";
    return "INSTALLATION";
  }

  return "COMPLAINT";
}