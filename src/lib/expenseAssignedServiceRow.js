import { plannedListCategory } from "@/lib/plannedListCategory";

export function serviceTypeLabelFromCategory(category) {
  const c = String(category || "")
    .trim()
    .toUpperCase();
  return c === "INSTALLATION" ? "Installation" : "Service complaint";
}

/** API/UI row for expense service picker. */
export function formatExpenseAssignedService(row) {
  const category = plannedListCategory(row);
  const delivery =
    String(row?.relocate_address_latest ?? "").trim() ||
    String(row?.installed_address_from_wp ?? "").trim() ||
    "";

  return {
    service_id: row.service_id,
    customer_name: String(row?.customer_name_from_wp ?? "").trim() || "—",
    company_name: String(row?.product_name_from_wp ?? "").trim() || "—",
    delivery_address: delivery || "—",
    model: String(row?.model ?? "").trim() || "—",
    service_type: serviceTypeLabelFromCategory(category),
    service_type_key: category,
    status: String(row?.status ?? "").trim() || "",
  };
}