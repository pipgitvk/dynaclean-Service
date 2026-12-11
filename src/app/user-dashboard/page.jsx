// app/user-dashboard/page.jsx
import { cookies } from "next/headers";
import { jwtVerify } from "jose";
import { getDbConnection } from "@/lib/db";
import UpcomingTasks from "@/components/task/UpcomingTasks";
import AttendanceTracker from "@/components/AttendanceTracker";
import ProfilePicUploader from "./ProfilePicUploader";
import InfoBox from "@/components/InfoBox";
import { ensureServiceRecordsCompletedAtColumn } from "@/lib/ensureServiceRecordsCompletedAt";
import { shouldShowServiceRecord } from "@/lib/serviceRecordVisibility";

const JWT_SECRET = process.env.JWT_SECRET || "your-secret";

export default async function UserDashboardPage() {
  const cookieStore = await cookies();
  // ✅ Prioritize impersonation_token over the regular token
  const token =
    cookieStore.get("impersonation_token")?.value ||
    cookieStore.get("token")?.value;

  if (!token) {
    return <p className="text-red-600">Unauthorized</p>;
  }

  try {
    const { payload } = await jwtVerify(
      token,
      new TextEncoder().encode(JWT_SECRET)
    );

    const username = payload.username;

    const connection = await getDbConnection();
    await ensureServiceRecordsCompletedAtColumn(connection);

    // The SQL query correctly finds the user based on the username from the token
    const [rows] = await connection.execute(
      `
      SELECT username, email, empId, userRole FROM emplist WHERE username = ?
      UNION
      SELECT username, email, empId, userRole FROM rep_list WHERE username = ?
      `,
      [username, username]
    );

    const [statusRows] = await connection.execute(
      `SELECT sr.status, sr.completed_at,
        EXISTS (
          SELECT 1
          FROM installation_reports ir
          WHERE ir.service_id = sr.service_id
            AND UPPER(TRIM(ir.status)) = 'COMPLETED'
        ) AS has_completed_installation_report
       FROM service_records sr
       WHERE sr.assigned_to = ?`,
      [username],
    );

    const plannedCount = statusRows.filter(
      (row) =>
        String(row.status || "").trim().toUpperCase() === "PLANNED" &&
        shouldShowServiceRecord(row),
    ).length;

    const completedCount = statusRows.filter(
      (row) =>
        String(row.status || "").trim().toUpperCase() === "COMPLETED" &&
        shouldShowServiceRecord(row),
    ).length;

    const [nrows] = await connection.execute(
      `
  SELECT
    SUM(status = 'PENDING FOR SPARES') AS pending_spares_count,
    SUM(status = 'PENDING') AS pending_count,
    SUM(status = 'WORKED') AS worked_count
  FROM service_records
  WHERE assigned_to = ?
  `,
      [username]
    );

    const pendingSparesCount = Number(nrows[0]?.pending_spares_count ?? 0);
    const pendingCount = Number(nrows[0]?.pending_count ?? 0);
    const workedCount = Number(nrows[0]?.worked_count ?? 0);

    const user = rows[0];

    if (!user) {
      return <p className="text-red-600">User not found</p>;
    }

    return (
      <div className="space-y-3 md:space-y-4">
        {/* Header Section */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 p-4 md:p-6 bg-white rounded-xl shadow-md">
          <ProfilePicUploader user={user} />
          <div className="space-y-2 text-center md:text-left">
            <h1 className="text-2xl md:text-4xl font-semibold text-gray-900 tracking-tight">
              Welcome, <span className="text-green-700">{user.username}</span>
            </h1>
            <p className="text-sm font-medium text-gray-500">
              Role:{" "}
              <span className="text-gray-700">
                {user.userRole === "HR" ? "HR Executive" : user.userRole}
              </span>
            </p>
          </div>
          <div className="flex justify-center md:justify-end">
            <AttendanceTracker username={user.username} />
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 md:gap-4">
          <InfoBox
            title="Completed"
            number={completedCount}
            url="/user-dashboard/view_service_reports?status=COMPLETED"
            bgColor="#10b981"
          />
          <InfoBox
            title="Pending"
            number={pendingCount}
            url="/user-dashboard/view_service_reports?status=PENDING"
            bgColor="#ef4444"
          />
          <InfoBox
            title="PENDING FOR SPARES"
            number={pendingSparesCount}
            url="/user-dashboard/view_service_reports?status=PENDING FOR SPARES"
            bgColor="#e08719"
          />
          <InfoBox
            title="Worked"
            number={workedCount}
            url="/user-dashboard/view_service_reports?status=WORKED"
            bgColor="#f59e0b"
          />
          <InfoBox
            title="Planned"
            number={plannedCount}
            url="/user-dashboard/view_service_reports?status=PLANNED"
            bgColor="#0ea5e9"
          />
        </div>

        {/* Tasks Section */}
        <div className="bg-white rounded-xl shadow-md p-4 md:p-6">
          <UpcomingTasks leadSource={username} />
        </div>
      </div>
    );
  } catch (error) {
    const msg =
      error?.sqlMessage ?? error?.message ?? "Unknown error";
    // Avoid console.error here — it triggers the Next.js dev overlay for handled failures.
    if (process.env.NODE_ENV === "development") {
      console.warn("[user-dashboard]", msg);
    }
    const isDbAuth =
      error?.code === "ER_ACCESS_DENIED_ERROR" || error?.errno === 1045;
    return (
      <p className="text-red-600">
        Failed to load dashboard.
        {isDbAuth && process.env.NODE_ENV === "development" && (
          <span className="block mt-2 text-sm text-gray-700">
            Database login failed. If you use a remote host (e.g. Hostinger), set{" "}
            <code className="bg-gray-100 px-1 rounded">DB_HOST</code> to that
            hostname, not localhost, and ensure{" "}
            <code className="bg-gray-100 px-1 rounded">DB_USER</code> /{" "}
            <code className="bg-gray-100 px-1 rounded">DB_PASSWORD</code> match
            that server.
          </span>
        )}
      </p>
    );
  }
}
