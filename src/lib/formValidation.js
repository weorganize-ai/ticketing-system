export const MAX_NAME_LENGTH = 120;
export const MAX_DESCRIPTION_LENGTH = 5000;
export const MAX_INTEGER = 2147483647;

export function validEmail(value) {
  if (typeof value !== "string" || value.length > 254) return false;
  const [local, domain, extra] = value.split("@");
  return extra === undefined && Boolean(domain) && local.length <= 64 &&
    /^[a-z\d!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z\d!#$%&'*+/=?^_`{|}~-]+)*$/i.test(local) &&
    domain.includes(".") && domain.split(".").every((part) => /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(part));
}

export function validEventDate(value) {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) return false;
  const date = /^(\d{4})-(\d{2})-(\d{2})(?:T|$)/.exec(value);
  if (!date) return false;
  const day = new Date(`${date[1]}-${date[2]}-${date[3]}T00:00:00Z`);
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === date[0].slice(0, 10);
}

export function validText(value, maxLength, required = false) {
  if (value === undefined && !required) return true;
  return typeof value === "string" && value.length <= maxLength &&
    !value.includes("\0") && (!required || Boolean(value.trim()));
}

export function validWebsite(value) {
  if (!value) return true;
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function validSlug(value) {
  return typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 60;
}

export function validInteger(value, min = 0, max = MAX_INTEGER) {
  return Number.isInteger(value) && value >= min && value <= max;
}

export function validPrice(value) {
  return /^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(String(value)) && validInteger(Math.round(Number(value) * 100));
}

export function validPromoCode(value) {
  return typeof value === "string" && /^[a-z\d_-]{1,60}$/i.test(value);
}
