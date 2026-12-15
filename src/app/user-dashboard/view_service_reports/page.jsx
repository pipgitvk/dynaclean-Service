// app/service-reports/page.js

import { getDbConnection } from "@/lib/db"; // DB connection utility
import ServiceTable from "@/components/services/ServiceTable"; // Import the new Table Component
import { cookies } from "next/headers";

import { getSessionPayload, getUsernameFromPayload } from "@/lib/auth";
import { ensureServiceRecordsCompletedAtColumn } from "@/lib/ensureServiceRecordsCompletedAt";
import { ensureIncompleteServiceReportsTable } from "@/lib/ensureIncompleteServiceReportsTable";
import { ensureServiceRecordsEngineerStatusColumn } from "@/lib/ensureServiceRecordsEngineerStatusColumn";
import {
  resolveEngineerStatusForPlannedList,
  resolveServiceEngineerStatusForPlannedList,
} from "@/lib/engineerServiceStatus";
import { ensureServiceEngineerStatusColumnOnServiceRecords } from "@/lib/ensureServiceEngineerStatusColumn";
import { plannedListCategory } from "@/lib/plannedListCategory";
import { shouldShowPlannedServiceReportRow } from "@/lib/plannedServiceReportsVisibility";
import { getISTCalendarDate } from "@/lib/istDateTime";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function ViewServiceReportsPage() {
  let serviceRecords = [];
  let plannedComplaintCount = 0;
  let plannedInstallationCount = 0;

  const cookieStore = await cookies();
  const token = cookieStore.get("token")?.value;
  let role = "Unknown";

  const payload = await getSessionPayload();
  if (!payload) {
    // You can handle unauthorized access here, e.g., redirect or return an error
    return null;
  }

  role = payload.role;
  const user = getUsernameFromPayload(payload);
  if (!user) {
    return null;
  }

  try {
    const conn = await getDbConnection();
    await ensureServiceRecordsCompletedAtColumn(conn);
    await ensureServiceRecordsEngineerStatusColumn(conn);
    await ensureServiceEngineerStatusColumnOnServiceRecords(conn);
    await ensureIncompleteServiceReportsTable(conn);
    const sql = `
  SELECT
    sr.*,
    wp.customer_name AS customer_name_from_wp,
    wp.installed_address AS installed_address_from_wp,
    wp.email, wp.contact, wp.invoice_date, wp.product_name, wp.specification, wp.model,
    wp.site_email, wp.site_contact, wp.site_person,
    (
      SELECT GROUP_CONCAT(srp.id ORDER BY srp.id SEPARATOR ',')
      FROM service_reports srp
      WHERE srp.service_id = sr.service_id
        AND srp.service_date IS NOT NULL
    ) AS report_ids,
    (
      SELECT GROUP_CONCAT(srp.service_date ORDER BY srp.id SEPARATOR ',')
      FROM service_reports srp
      WHERE srp.service_id = sr.service_id
        AND srp.service_date IS NOT NULL
    ) AS report_dates,
    (
      SELECT isr.service_type
      FROM incomplete_service_reports isr
      WHERE isr.service_id = sr.service_id
      ORDER BY isr.id DESC
      LIMIT 1
    ) AS incomplete_service_type,
    (
      SELECT isr.pending_status
      FROM incomplete_service_reports isr
      WHERE isr.service_id = sr.service_id
      ORDER BY isr.id DESC
      LIMIT 1
    ) AS latest_incomplete_pending_status,
    (
      SELECT isr.engineer_status
      FROM incomplete_service_reports isr
      WHERE isr.service_id = sr.service_id
      ORDER BY isr.id DESC
      LIMIT 1
    ) AS latest_incomplete_engineer_status,
    (
      SELECT isr.service_engineer_status
      FROM incomplete_service_reports isr
      WHERE isr.service_id = sr.service_id
      ORDER BY isr.id DESC
      LIMIT 1
    ) AS latest_incomplete_service_engineer_status,
    (
      SELECT isr.reschedule_date
      FROM incomplete_service_reports isr
      WHERE isr.service_id = sr.service_id
        AND UPPER(TRIM(isr.pending_status)) = 'RESCHEDULE REQUEST'
      ORDER BY isr.id DESC
      LIMIT 1
    ) AS engineer_reschedule_date,
    (
      SELECT isr.reschedule_note
      FROM incomplete_service_reports isr
      WHERE isr.service_id = sr.service_id
        AND UPPER(TRIM(isr.pending_status)) = 'RESCHEDULE REQUEST'
      ORDER BY isr.id DESC
      LIMIT 1
    ) AS engineer_reschedule_note,
    (
      SELECT isr.reschedule_approval_status
      FROM incomplete_service_reports isr
      WHERE isr.service_id = sr.service_id
        AND isr.reschedule_approval_status IS NOT NULL
        AND TRIM(isr.reschedule_approval_status) <> ''
      ORDER BY isr.id DESC
      LIMIT 1
    ) AS reschedule_approval_status,
    (
      SELECT wprh.relocate_address
      FROM warranty_product_relocation_history wprh
      WHERE wprh.serial_number COLLATE utf8mb4_unicode_ci =
        sr.serial_number COLLATE utf8mb4_unicode_ci
      ORDER BY wprh.id DESC
      LIMIT 1
    ) AS relocate_address_latest,
    (
      SELECT wprh.site_person
      FROM warranty_product_relocation_history wprh
      WHERE wprh.serial_number COLLATE utf8mb4_unicode_ci =
        sr.serial_number COLLATE utf8mb4_unicode_ci
      ORDER BY wprh.id DESC
      LIMIT 1
    ) AS relocate_site_person,
    (
      SELECT wprh.site_contact
      FROM warranty_product_relocation_history wprh
      WHERE wprh.serial_number COLLATE utf8mb4_unicode_ci =
        sr.serial_number COLLATE utf8mb4_unicode_ci
      ORDER BY wprh.id DESC
      LIMIT 1
    ) AS relocate_site_contact,
    EXISTS (
      SELECT 1
      FROM installation_reports ir
      WHERE ir.service_id = sr.service_id
    ) AS has_installation_report,
    EXISTS (
      SELECT 1
      FROM incomplete_service_reports isr
      WHERE isr.service_id = sr.service_id
        AND UPPER(TRIM(isr.engineer_status)) = 'ACCEPTED REQUEST'
    ) AS has_incomplete_accept_log
  FROM service_records sr
  LEFT JOIN warranty_products wp ON sr.serial_number COLLATE utf8mb4_unicode_ci = wp.serial_number
  WHERE LOWER(TRIM(sr.assigned_to)) = LOWER(TRIM(?))
  ORDER BY sr.service_id DESC;
`;

    const [rows] = await conn.execute(sql, [user]);

    const visibleRows = rows.filter((row) =>
      shouldShowPlannedServiceReportRow(row),
    );

    plannedComplaintCount = visibleRows.filter(
      (row) => plannedListCategory(row) === "COMPLAINT",
    ).length;
    plannedInstallationCount = visibleRows.filter(
      (row) => plannedListCategory(row) === "INSTALLATION",
    ).length;

    serviceRecords = visibleRows.map((row) => ({
      ...row,
      list_category: plannedListCategory(row),
      customer_name: row.customer_name_from_wp || "N/A",
      installed_address:
        String(row.relocate_address_latest ?? "").trim() ||
        row.installed_address_from_wp ||
        "N/A",
      site_email: row.site_email || "N/A",
      site_contact:
        String(row.relocate_site_contact ?? "").trim() ||
        row.site_contact ||
        "N/A",
      site_person:
        String(row.relocate_site_person ?? "").trim() ||
        row.site_person ||
        "N/A",
      model: row.model || "N/A",
      // Ensure the date fields are converted to a readable string format
      completed_date: row.completed_date
        ? new Date(row.completed_date).toLocaleDateString()
        : "N/A",
      // IST calendar YYYY-MM-DD for client-side date range filter
      _filterComplaintYmd: row.complaint_date
        ? getISTCalendarDate(new Date(row.complaint_date))
        : null,
      _filterCompletedYmd: row.completed_date
        ? getISTCalendarDate(new Date(row.completed_date))
        : null,
      completed_at: row.completed_at ?? null,
      engineer_status: resolveEngineerStatusForPlannedList(row),
      service_engineer_status: resolveServiceEngineerStatusForPlannedList(row),
      planned_date: row.planned_date
        ? new Date(row.planned_date).toLocaleDateString()
        : row.planned_date,
      _filterPlannedYmd: row.planned_date
        ? getISTCalendarDate(new Date(row.planned_date))
        : null,
    }));

    // conn.end();
  } catch (error) {
    console.error("Error fetching service records:", error);
    serviceRecords = [];
  }

  return (
    <div className="min-h-screen bg-gray-100 p-4 sm:p-8">
      <div className="mx-auto">
        <h2 className="text-3xl text-gray-800 text-center">Service Reports</h2>
        <ServiceTable
          serviceRecords={serviceRecords}
          role={role}
          plannedOnlyFilters
          plannedComplaintCount={plannedComplaintCount}
          plannedInstallationCount={plannedInstallationCount}
        />
      </div>
    </div>
  );
}
