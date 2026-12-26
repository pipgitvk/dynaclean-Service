import { parseChecklistCsv } from "@/lib/serviceChecklistItems";

/** Latest incomplete row → plain object for complete-service form (Requires the spares). */
export function mapIncompleteRowToSparesSnapshot(row) {
  if (!row) return null;
  return {
    checklist: row.checklist ?? "",
    nature_of_complaint: row.nature_of_complaint ?? "",
    observation: row.observation ?? "",
    action_taken: row.action_taken ?? "",
    engineers_remark:
      row.engineer_remarks ?? row.engineer_notes ?? "",
    defects_found: row.defects_on_inspection ?? "",
    service_rating: row.service_rating ?? "",
    customer_feedback: row.customer_feedback ?? "",
    status_note: row.status_note ?? "",
    spare_replaced: row.spare_replaced ?? "",
    spare_to_be_replaced: row.spare_to_be_replaced ?? "",
    trainees_json: row.trainees_json ?? null,
    authorized_person_name: row.authorized_person_name ?? "",
    authorized_person_designation: row.authorized_person_designation ?? "",
    authorized_person_mobile: row.authorized_person_mobile ?? "",
    authorized_person_sign: row.authorized_person_sign ?? "",
    customer_name: row.customer_name ?? "",
    customer_designation: row.customer_designation ?? "",
    customer_mobile: row.customer_mobile ?? "",
    customer_sign: row.customer_sign ?? "",
    latitude: row.latitude ?? "",
    longitude: row.longitude ?? "",
    location_address: row.location_address ?? "",
  };
}

export function parseTraineesFromIncompleteJson(raw) {
  if (!raw) {
    return [{ id: 1, name: "", designation: "", contact: "" }];
  }
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [{ id: 1, name: "", designation: "", contact: "" }];
    }
    return parsed.map((t, index) => ({
      id: t.id ?? index + 1,
      name: t.name ?? "",
      designation: t.designation ?? "",
      contact: t.contact ?? "",
    }));
  } catch {
    return [{ id: 1, name: "", designation: "", contact: "" }];
  }
}

export function sparePartsFromIncompleteSnapshot(snapshot) {
  const replaced = String(snapshot?.spare_replaced ?? "")
    .split(",")
    .map((s) => s.trim());
  const toReplace = String(snapshot?.spare_to_be_replaced ?? "")
    .split(",")
    .map((s) => s.trim());
  const maxLen = Math.max(replaced.length, toReplace.length, 1);
  const rows = [];
  for (let i = 0; i < maxLen; i++) {
    const r = replaced[i] ?? "";
    const t = toReplace[i] ?? "";
    if (i === 0 || r || t) {
      rows.push({ replaced: r, tobereplaced: t });
    }
  }
  return rows.length ? rows : [{ replaced: "", tobereplaced: "" }];
}

/** Merge snapshot into form field object (keeps service_id, status, dates from caller). */
export function formFieldsFromSparesSnapshot(snapshot, baseFields) {
  if (!snapshot) return baseFields;
  return {
    ...baseFields,
    checklist: parseChecklistCsv(snapshot.checklist),
    nature_of_complaint: snapshot.nature_of_complaint || "",
    observation: snapshot.observation || "",
    action_taken: snapshot.action_taken || "",
    engineers_remark: snapshot.engineers_remark || "",
    defects_found: snapshot.defects_found || "",
    service_rating: snapshot.service_rating || "",
    customer_feedback: snapshot.customer_feedback || "",
    authorized_person_name: snapshot.authorized_person_name || "",
    authorized_person_designation: snapshot.authorized_person_designation || "",
    authorized_person_mobile: snapshot.authorized_person_mobile || "",
    customer_name: snapshot.customer_name || "",
    customer_designation: snapshot.customer_designation || "",
    customer_mobile: snapshot.customer_mobile || "",
    latitude: snapshot.latitude || "",
    longitude: snapshot.longitude || "",
    location_address: snapshot.location_address || "",
  };
}

export function emptyNewReportFormFields(service) {
  return {
    service_id: service.service_id,
    serial_number: service.serial_number,
    status: "SELECT",
    completion_remark: "",
    completed_date: "",
    checklist: [],
    nature_of_complaint: "",
    observation: "",
    action_taken: "",
    service_rating: "",
    customer_feedback: "",
    authorized_person_name: "",
    authorized_person_designation: "",
    authorized_person_mobile: "",
    customer_name: "",
    customer_designation: "",
    customer_mobile: "",
    engineers_remark: "",
    defects_found: "",
    latitude: "",
    longitude: "",
    location_address: "",
  };
}