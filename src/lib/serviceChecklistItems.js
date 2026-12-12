/** Spares checklist options (stored in DB column `checklist` as comma-separated). */
export const SERVICE_SPARES_ITEMS = [
  "Voltage (V)",
  "Condition of Motor",
  "Check Squeegee blades / Adjust",
  "Amperages (Amps)",
  "Greasing Cleaned / Done",
  "Condition of Handle",
  "Switches Checked",
  "Filters Cleaned / Checked",
  "Condition of Wheels",
  "Condition of Elec Cable",
  "Condition of Belt",
  "Check Oil / TOP UP Done",
  "Fuse Checked",
  "Condition of Coupling / Drive Disk",
  "Check Battery Condition / Electrolyte",
  "Condition of Carbon Brush",
  "Condition of Rubber Brush",
  "Check Brush Condition",
];

export const SERVICE_SPARES_SECTION_LABEL = "SPARES";

/** @deprecated use SERVICE_SPARES_ITEMS */
export const CHECKLIST_ITEMS = SERVICE_SPARES_ITEMS;

export function parseChecklistCsv(value) {
  if (value == null || value === "") return [];
  if (Array.isArray(value)) {
    return value.map((s) => String(s).trim()).filter(Boolean);
  }
  return String(value)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isChecklistItemSelected(selected, item) {
  const set = new Set(parseChecklistCsv(selected));
  return set.has(item);
}