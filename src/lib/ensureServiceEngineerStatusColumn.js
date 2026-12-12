import { getDbConnection } from "@/lib/db";

/** 1 = accepted request, 0 = otherwise (both tables use the same column). */
export async function ensureServiceEngineerStatusColumnOnServiceRecords(conn) {
  const db = conn || (await getDbConnection());
  const [cols] = await db.execute(
    `SELECT COLUMN_NAME
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'service_records'
       AND COLUMN_NAME = 'service_engineer_status'`,
  );

  if (cols.length === 0) {
    await db.execute(
      `ALTER TABLE service_records
       ADD COLUMN service_engineer_status TINYINT(1) NOT NULL DEFAULT 0`,
    );
    await db.execute(
      `UPDATE service_records
       SET service_engineer_status = 1
       WHERE UPPER(TRIM(engineer_status)) = 'ACCEPTED REQUEST'`,
    );
  }

  return db;
}

export async function ensureServiceEngineerStatusColumnOnIncomplete(conn) {
  const db = conn || (await getDbConnection());
  const [cols] = await db.execute(
    `SELECT COLUMN_NAME
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'incomplete_service_reports'
       AND COLUMN_NAME = 'service_engineer_status'`,
  );

  if (cols.length === 0) {
    await db.execute(
      `ALTER TABLE incomplete_service_reports
       ADD COLUMN service_engineer_status TINYINT(1) NOT NULL DEFAULT 0`,
    );
    await db.execute(
      `UPDATE incomplete_service_reports
       SET service_engineer_status = 1
       WHERE UPPER(TRIM(engineer_status)) = 'ACCEPTED REQUEST'
          OR UPPER(TRIM(pending_status)) = 'ACCEPTED REQUEST'`,
    );
  }

  return db;
}