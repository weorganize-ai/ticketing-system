export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;
export const PASSWORD_LENGTH_HINT = `Use ${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTH} characters.`;

export function newPasswordProblem(password, confirmation = password) {
  if (typeof password !== "string" || password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    return PASSWORD_LENGTH_HINT;
  }
  if (!password.trim()) return "Enter a password that contains more than whitespace.";
  if (password !== confirmation) return "The passwords don’t match.";
  return "";
}
