import { getDbConnection } from "@/lib/db";

const CREATE_INCOMPLETE_SERVICE_REPORTS = `
CREATE TABLE IF NOT EXISTS incomplete_service_reports (
  id INT AUTO_INCREMENT PRIMARY KEY,
  service_id INT NOT NULL,
  service_type VARCHAR(32) NOT NULL DEFAULT 'COMPLAINT',
  service_record_status VARCHAR(64) NULL,
  pending_status VARCHAR(64) NOT NULL,
  service_date DATE NULL,
  checklist TEXT NULL,
  nature_of_complaint TEXT NULL,
  observation TEXT NULL,
  action_taken TEXT NULL,
  engineer_notes TEXT NULL,
  spare_replaced TEXT NULL,
  spare_to_be_replaced TEXT NULL,
  trainees_json TEXT NULL,
  defects_on_inspection TEXT NULL,
  engineer_remarks TEXT NULL,
  service_rating VARCHAR(64) NULL,
  customer_feedback TEXT NULL,
  authorized_person_name VARCHAR(255) NULL,
  authorized_person_sign VARCHAR(512) NULL,
  authorized_person_designation VARCHAR(255) NULL,
  authorized_person_mobile VARCHAR(64) NULL,
  customer_name VARCHAR(255) NULL,
  customer_sign VARCHAR(512) NULL,
  customer_designation VARCHAR(255) NULL,
  customer_mobile VARCHAR(64) NULL,
  attachments TEXT NULL,
  latitude VARCHAR(64) NULL,
  longitude VARCHAR(64) NULL,
  location_address TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_incomplete_service_reports_service_id (service_id),
  INDEX idx_incomplete_service_reports_service_type (service_type)
)`;

export async function ensureIncompleteServiceReportsTable(conn) {
  const db = conn || (await getDbConnection());
  await db.execute(CREATE_INCOMPLETE_SERVICE_REPORTS);

  const [typeCols] = await db.execute(
    `SELECT COLUMN_NAME
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'incomplete_service_reports'
       AND COLUMN_NAME = 'service_type'`,
  );

  if (typeCols.length === 0) {
    await db.execute(
      `ALTER TABLE incomplete_service_reports
       ADD COLUMN service_type VARCHAR(32) NOT NULL DEFAULT 'COMPLAINT' AFTER service_id`,
    );
    await db.execute(
      `UPDATE incomplete_service_reports isr
       INNER JOIN service_records sr ON sr.service_id = isr.service_id
       SET isr.service_type = UPPER(TRIM(sr.service_type))
       WHERE sr.service_type IN ('COMPLAINT', 'INSTALLATION')`,
    );
  }

  const [recordStatusCols] = await db.execute(
    `SELECT COLUMN_NAME
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'incomplete_service_reports'
       AND COLUMN_NAME = 'service_record_status'`,
  );

  if (recordStatusCols.length === 0) {
    await db.execute(
      `ALTER TABLE incomplete_service_reports
       ADD COLUMN service_record_status VARCHAR(64) NULL AFTER service_type`,
    );
    await db.execute(
      `UPDATE incomplete_service_reports isr
       INNER JOIN service_records sr ON sr.service_id = isr.service_id
       SET isr.service_record_status = UPPER(TRIM(sr.status))`,
    );
  }

  const rescheduleCols = [
    { name: "reschedule_date", ddl: "DATE NULL DEFAULT NULL" },
    { name: "reschedule_note", ddl: "TEXT NULL" },
    { name: "reschedule_approval_status", ddl: "VARCHAR(32) NULL DEFAULT NULL" },
  ];

  for (const col of rescheduleCols) {
    const [exists] = await db.execute(
      `SELECT COLUMN_NAME
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'incomplete_service_reports'
         AND COLUMN_NAME = ?`,
      [col.name],
    );
    if (exists.length === 0) {
      await db.execute(
        `ALTER TABLE incomplete_service_reports ADD COLUMN ${col.name} ${col.ddl}`,
      );
    }
  }

  const [statusNoteCol] = await db.execute(
    `SELECT COLUMN_NAME
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'incomplete_service_reports'
       AND COLUMN_NAME = 'status_note'`,
  );
  if (statusNoteCol.length === 0) {
    await db.execute(
      `ALTER TABLE incomplete_service_reports
       ADD COLUMN status_note TEXT NULL`,
    );
  }

  const [engineerStatusCol] = await db.execute(
    `SELECT COLUMN_NAME
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'incomplete_service_reports'
       AND COLUMN_NAME = 'engineer_status'`,
  );
  if (engineerStatusCol.length === 0) {
    await db.execute(
      `ALTER TABLE incomplete_service_reports
       ADD COLUMN engineer_status VARCHAR(64) NULL`,
    );
  }

  const [serviceEngineerFlagCol] = await db.execute(
    `SELECT COLUMN_NAME
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'incomplete_service_reports'
       AND COLUMN_NAME = 'service_engineer_status'`,
  );
  if (serviceEngineerFlagCol.length === 0) {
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