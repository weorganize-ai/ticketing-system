export const CONTACT_PHONE_HINT = "Include the country code. Use 7–15 digits.";
export const CONTACT_PHONE_MAX_LENGTH = 40;

export function validContactPhone(phone) {
  return typeof phone === "string" &&
    phone.length <= CONTACT_PHONE_MAX_LENGTH &&
    /^\+?[\d ().-]+$/.test(phone) &&
    /^\d{7,15}$/.test(phone.replace(/\D/g, ""));
}
