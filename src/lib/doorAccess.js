export function doorPath(orgId, page = "sign-in") {
  return orgId ? `/door/${page}/${encodeURIComponent(orgId)}` : "/door/sign-in";
}
