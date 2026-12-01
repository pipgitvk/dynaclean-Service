/** rep_list.status: 1 = active; 0 (or other) = inactive */
export function isRepListUserActive(row) {
  if (!row || row.status === undefined || row.status === null) {
    return true;
  }
  const s = String(row.status).trim().toLowerCase();
  if (s === "0" || s === "inactive" || s === "no" || s === "false") {
    return false;
  }
  if (s === "1" || s === "active" || s === "yes" || s === "true") {
    return true;
  }
  return Number(row.status) === 1;
}