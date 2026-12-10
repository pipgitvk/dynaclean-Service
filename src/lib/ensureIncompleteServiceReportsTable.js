import { getDbConnection } from "@/lib/db";

const CREATE_INCOMPLETE_SERVICE_REPORTS = `
CREATE TABLE IF NOT EXISTS incomplete_service_reports (
  id INT AUTO_INCREMENT PRIMARY KEY,
  service_id INT NOT NULL,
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
  INDEX idx_incomplete_service_reports_service_id (service_id)
)`;

export async function ensureIncompleteServiceReportsTable(conn) {
  const db = conn || (await getDbConnection());
  await db.execute(CREATE_INCOMPLETE_SERVICE_REPORTS);
  return db;
}