import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { jwtVerify } from "jose";
import { getDbConnection } from "@/lib/db";
import { getJwtSecretBytes, getUsernameFromPayload } from "@/lib/auth";
import { formatExpenseAssignedService } from "@/lib/expenseAssignedServiceRow";
import { ensureIncompleteServiceReportsTable } from "@/lib/ensureIncompleteServiceReportsTable";

export const dynamic = "force-dynamic";

async function getSessionUserFromCookies() {
  const cookieStore = await cookies();
  const token =
    cookieStore.get("impersonation_token")?.value ||
    cookieStore.get("token")?.value;
  if (!token) return null;
  const { payload } = await jwtVerify(token, getJwtSecretBytes());
  const username = getUsernameFromPayload(payload);
  if (!username) return null;
  return { username };
}

export async function GET() {
  try {
    const session = await getSessionUserFromCookies();
    if (!session?.username) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const conn = await getDbConnection();
    try {
      await ensureIncompleteServiceReportsTable(conn);
    } catch {
      /* optional table on older DBs */
    }
    const [rows] = await conn.execute(
      `SELECT
        sr.service_id,
        sr.service_type,
        sr.complaint_summary,
        sr.status,
        wp.customer_name AS customer_name_from_wp,
        wp.product_name AS product_name_from_wp,
        wp.model,
        wp.installed_address AS installed_address_from_wp,
        (
          SELECT isr.service_type
          FROM incomplete_service_reports isr
          WHERE isr.service_id = sr.service_id
          ORDER BY isr.id DESC
          LIMIT 1
        ) AS incomplete_service_type,
        (
          SELECT wprh.relocate_address
          FROM warranty_product_relocation_history wprh
          WHERE wprh.serial_number COLLATE utf8mb4_unicode_ci =
            sr.serial_number COLLATE utf8mb4_unicode_ci
          ORDER BY wprh.id DESC
          LIMIT 1
        ) AS relocate_address_latest
       FROM service_records sr
       LEFT JOIN warranty_products wp
         ON sr.serial_number COLLATE utf8mb4_unicode_ci = wp.serial_number
       WHERE sr.assigned_to = ?
       ORDER BY sr.service_id DESC`,
      [session.username],
    );

    const services = rows.map((row) => formatExpenseAssignedService(row));
    return NextResponse.json({ services });
  } catch (err) {
    console.error("[expenses/assigned-services GET]", err);
    return NextResponse.json(
      { error: "Failed to load assigned services" },
      { status: 500 },
    );
  }
}