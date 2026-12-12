export const INCOMPLETE_REPORT_TYPES = new Set(["COMPLAINT", "INSTALLATION"]);

export function resolveIncompleteReportType(serviceType, installationLayout) {
  const fromForm = String(serviceType || "")
    .trim()
    .toUpperCase();
  if (fromForm === "COMPLAINT") return "COMPLAINT";
  if (fromForm === "INSTALLATION") return "INSTALLATION";
  if (installationLayout) return "INSTALLATION";
  return "COMPLAINT";
}