import { NextResponse } from "next/server";
import { getDbConnection } from "@/lib/db";
import { getSessionPayload, getUsernameFromPayload } from "@/lib/auth";
import { canEngineerPatchServiceRecord } from "@/lib/serviceAssignee";
import { ensureServiceRecordsEngineerStatusColumn } from "@/lib/ensureServiceRecordsEngineerStatusColumn";
import {
  ensureServiceEngineerStatusColumnOnIncomplete,
  ensureServiceEngineerStatusColumnOnServiceRecords,
} from "@/lib/ensureServiceEngineerStatusColumn";
import { ensureIncompleteServiceReportsTable } from "@/lib/ensureIncompleteServiceReportsTable";
import {
  isAllowedEngineerServiceStatus,
  normalizeEngineerServiceStatus,
  serviceEngineerStatusFlag,
} from "@/lib/engineerServiceStatus";
import { normalizeRescheduleApprovalStatus } from "@/lib/rescheduleApprovalStatus";

export const dynamic = "force-dynamic";

const RESCHEDULE_PENDING_STATUS = "RESCHEDULE REQUEST";
const ACCEPTED_REQUEST_STATUS = "ACCEPTED REQUEST";

function resolveIncompleteServiceType(serviceType) {
  const t = String(serviceType || "COMPLAINT")
    .trim()
    .toUpperCase();
  return t === "INSTALLATION" ? "INSTALLATION" : "COMPLAINT";
}

export async function PATCH(request, context) {
  try {
    const session = await getSessionPayload();
    const engineerUsername = getUsernameFromPayload(session);
    if (!engineerUsername) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { service_id: serviceId } = await context.params;
    if (!serviceId) {
      return NextResponse.json(
        { error: "Service ID is required" },
        { status: 400 },
      );
    }

    const body = await request.json();
    const nextStatus = normalizeEngineerServiceStatus(body?.engineer_status);
    if (!isAllowedEngineerServiceStatus(nextStatus)) {
      return NextResponse.json(
        { error: "Invalid engineer status" },
        { status: 400 },
      );
    }

    const rescheduleDateRaw = body?.reschedule_date;
    const rescheduleNote = String(body?.reschedule_note ?? "").trim();
    let rescheduleDate = null;

    if (nextStatus === RESCHEDULE_PENDING_STATUS) {
      const parsed = String(rescheduleDateRaw ?? "").trim();
      if (!parsed) {
        return NextResponse.json(
          { error: "Reschedule date is required" },
          { status: 400 },
        );
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(parsed)) {
        return NextResponse.json(
          { error: "Invalid reschedule date" },
          { status: 400 },
        );
      }
      rescheduleDate = parsed;
      if (!rescheduleNote) {
        return NextResponse.json(
          { error: "Reschedule note is required" },
          { status: 400 },
        );
      }
    }

    const conn = await getDbConnection();
    await ensureServiceRecordsEngineerStatusColumn(conn);
    await ensureServiceEngineerStatusColumnOnServiceRecords(conn);
    await ensureIncompleteServiceReportsTable(conn);
    await ensureServiceEngineerStatusColumnOnIncomplete(conn);

    const [[record]] = await conn.execute(
      `SELECT service_id, assigned_to, service_type, status, engineer_status
       FROM service_records WHERE service_id = ?`,
      [serviceId],
    );

    if (!record) {
      return NextResponse.json(
        { error: "Service record not found" },
        { status: 404 },
      );
    }

    const role = String(session.role || "").toUpperCase();
    const isAdmin = role === "ADMIN";
    const access = canEngineerPatchServiceRecord({
      assignee: record.assigned_to,
      engineerUsername,
      isAdmin,
    });
    if (!access.allowed) {
      return NextResponse.json(
        { error: "You are not assigned to this service" },
        { status: 403 },
      );
    }

    const [[latestIncomplete]] = await conn.execute(
      `SELECT engineer_status, service_engineer_status, reschedule_approval_status
       FROM incomplete_service_reports
       WHERE service_id = ?
       ORDER BY id DESC
       LIMIT 1`,
      [serviceId],
    );
    const currentEngineerStatus =
      latestIncomplete?.engineer_status != null &&
      String(latestIncomplete.engineer_status).trim() !== ""
        ? normalizeEngineerServiceStatus(latestIncomplete.engineer_status)
        : normalizeEngineerServiceStatus("PENDING UPDATE");
    const [[acceptLogRow]] = await conn.execute(
      `SELECT 1 AS ok
       FROM incomplete_service_reports
       WHERE service_id = ?
         AND UPPER(TRIM(engineer_status)) = 'ACCEPTED REQUEST'
       LIMIT 1`,
      [serviceId],
    );
    const hasIncompleteAcceptLog = Boolean(acceptLogRow?.ok);

    if (
      currentEngineerStatus === "ACCEPTED REQUEST" &&
      nextStatus !== "ACCEPTED REQUEST" &&
      hasIncompleteAcceptLog
    ) {
      return NextResponse.json(
        { error: "Accepted request cannot be changed" },
        { status: 409 },
      );
    }

    const [[latestRescheduleRequestRow]] = await conn.execute(
      `SELECT reschedule_approval_status, engineer_status
       FROM incomplete_service_reports
       WHERE service_id = ?
         AND (
           UPPER(TRIM(engineer_status)) = 'RESCHEDULE REQUEST'
           OR UPPER(TRIM(pending_status)) = 'RESCHEDULE REQUEST'
         )
       ORDER BY id DESC
       LIMIT 1`,
      [serviceId],
    );
    const pendingRescheduleApproval = normalizeRescheduleApprovalStatus(
      latestRescheduleRequestRow?.reschedule_approval_status,
    );
    if (
      currentEngineerStatus === RESCHEDULE_PENDING_STATUS &&
      nextStatus !== RESCHEDULE_PENDING_STATUS &&
      pendingRescheduleApproval !== "REJECTED" &&
      pendingRescheduleApproval !== "APPROVED"
    ) {
      return NextResponse.json(
        {
          error:
            "Reschedule request cannot be changed while approval is pending",
        },
        { status: 409 },
      );
    }

    const serviceEngineerFlag = serviceEngineerStatusFlag(nextStatus);

    if (access.shouldClaim) {
      await conn.execute(
        `UPDATE service_records
         SET engineer_status = ?,
             service_engineer_status = ?,
             assigned_to = ?
         WHERE service_id = ?`,
        [nextStatus, serviceEngineerFlag, engineerUsername, serviceId],
      );
    } else {
      await conn.execute(
        `UPDATE service_records
         SET engineer_status = ?,
             service_engineer_status = ?
         WHERE service_id = ?`,
        [nextStatus, serviceEngineerFlag, serviceId],
      );
    }

    const incompleteServiceType = resolveIncompleteServiceType(
      record.service_type,
    );
    const serviceRecordStatus = String(record.status || "")
      .trim()
      .toUpperCase();
    const logDate =
      rescheduleDate || new Date().toISOString().split("T")[0];

    if (nextStatus === RESCHEDULE_PENDING_STATUS) {
      await conn.execute(
        `INSERT INTO incomplete_service_reports (
          service_id,
          service_type,
          service_record_status,
          engineer_status,
          service_engineer_status,
          pending_status,
          service_date,
          reschedule_date,
          reschedule_note
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          serviceId,
          incompleteServiceType,
          serviceRecordStatus || null,
          nextStatus,
          serviceEngineerFlag,
          RESCHEDULE_PENDING_STATUS,
          logDate,
          rescheduleDate,
          rescheduleNote,
        ],
      );
    } else {
      await conn.execute(
        `INSERT INTO incomplete_service_reports (
          service_id,
          service_type,
          service_record_status,
          engineer_status,
          service_engineer_status,
          pending_status,
          service_date
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          serviceId,
          incompleteServiceType,
          serviceRecordStatus || null,
          nextStatus,
          serviceEngineerFlag,
          nextStatus,
          logDate,
        ],
      );
    }

    return NextResponse.json({
      success: true,
      service_id: serviceId,
      engineer_status: nextStatus,
      service_engineer_status: serviceEngineerFlag,
      engineer_reschedule_date: rescheduleDate,
      engineer_reschedule_note: rescheduleNote || null,
      ...(access.shouldClaim ? { assigned_to: engineerUsername } : {}),
    });
  } catch (error) {
    console.error("[engineer-status] PATCH failed:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to update status" },
      { status: 500 },
    );
  }
}