/** Rows shown on engineer Service Reports (planned jobs + open incomplete saves). */
export function isEngineerServiceReportsListRow(row) {
  const status = String(row?.status ?? "").trim().toUpperCase();
  if (status === "PLANNED") return true;

  const incompleteType = String(row?.incomplete_service_type ?? "")
    .trim()
    .toUpperCase();
  return incompleteType === "COMPLAINT" || incompleteType === "INSTALLATION";
}