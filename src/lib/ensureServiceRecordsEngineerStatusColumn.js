import { getDbConnection } from "@/lib/db";
import { DEFAULT_ENGINEER_SERVICE_STATUS } from "@/lib/engineerServiceStatus";

export async function ensureServiceRecordsEngineerStatusColumn(conn) {
  const db = conn || (await getDbConnection());
  const [cols] = await db.execute(
    `SELECT COLUMN_NAME
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'service_records'
       AND COLUMN_NAME = 'engineer_status'`,
  );

  if (cols.length === 0) {
    await db.execute(
      `ALTER TABLE service_records
       ADD COLUMN engineer_status VARCHAR(64) NOT NULL DEFAULT 'PENDING UPDATE'`,
    );
    await db.execute(
      `UPDATE service_records
       SET engineer_status = ?
       WHERE engineer_status IS NULL OR TRIM(engineer_status) = ''`,
      [DEFAULT_ENGINEER_SERVICE_STATUS],
    );
  }

  await db.execute(
    `UPDATE service_records
     SET engineer_status = 'ACCEPTED REQUEST'
     WHERE UPPER(TRIM(engineer_status)) = 'ACCEPTED'`,
  );

  return db;
}