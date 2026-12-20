import { useId, useState } from "react";
import { PASSWORD_LENGTH_HINT, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "../lib/password.js";
import ExperienceIcon from "./ExperienceIcon.jsx";

export default function PasswordField({ label = "Password", value, onChange, hint, current = false }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const toggle = visible ? "Hide" : "Show";

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="password-field-input">
        <input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={current ? "current-password" : "new-password"}
          autoCapitalize="none"
          spellCheck={false}
          required
          minLength={current ? undefined : PASSWORD_MIN_LENGTH}
          maxLength={PASSWORD_MAX_LENGTH}
          aria-describedby={hint ? `${id}-hint` : undefined}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          type="button"
          className="password-field-toggle"
          aria-label={`${toggle} ${label.toLowerCase()}`}
          aria-controls={id}
          onClick={() => setVisible((value) => !value)}
        >
          <ExperienceIcon name={visible ? "eyeOff" : "eye"} />
        </button>
      </div>
      {hint && <span className="field-hint" id={`${id}-hint`}>{hint}</span>}
    </div>
  );
}

export function NewPasswordFields({ label, password, confirmation, setPassword, setConfirmation }) {
  return (
    <div className="form-2col password-fields">
      <PasswordField
        label={label}
        value={password}
        onChange={setPassword}
        hint={`${PASSWORD_LENGTH_HINT} Passphrases, spaces and symbols are allowed.`}
      />
      <PasswordField label="Confirm password" value={confirmation} onChange={setConfirmation} />
    </div>
  );
}
