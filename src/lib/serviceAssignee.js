export function normalizeServiceAssignee(value) {
  return String(value ?? "").trim();
}

export function serviceAssigneeKey(value) {
  return normalizeServiceAssignee(value).toLowerCase();
}

const PLACEHOLDER_ASSIGNEE_KEYS = new Set([
  "",
  "not assigned",
  "unassigned",
  "na",
  "n/a",
  "none",
  "-",
]);

export function isPlaceholderServiceAssignee(value) {
  return PLACEHOLDER_ASSIGNEE_KEYS.has(serviceAssigneeKey(value));
}

export function engineerMatchesAssignee(assignee, engineerUsername) {
  const engineerKey = serviceAssigneeKey(engineerUsername);
  if (!engineerKey) return false;
  return serviceAssigneeKey(assignee) === engineerKey;
}

/**
 * Whether a non-admin engineer may PATCH engineer status on a service record.
 */
export function canEngineerPatchServiceRecord({
  assignee,
  engineerUsername,
  isAdmin,
}) {
  if (isAdmin) {
    return { allowed: true, shouldClaim: false };
  }
  if (engineerMatchesAssignee(assignee, engineerUsername)) {
    return { allowed: true, shouldClaim: false };
  }
  if (isPlaceholderServiceAssignee(assignee)) {
    return { allowed: true, shouldClaim: true };
  }
  return { allowed: false, shouldClaim: false };
}