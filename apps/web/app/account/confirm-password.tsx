"use client";

import { useState } from "react";

export function ConfirmPassword({ mismatch }: { mismatch: boolean }) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <div className="signup-password">
        <label htmlFor="confirm-password">Confirm password</label>
        <input id="confirm-password" name="confirmPassword" type={visible ? "text" : "password"}
          autoComplete="new-password" placeholder="Re-enter your password" required
          aria-invalid={mismatch} aria-describedby={mismatch ? "password-mismatch" : undefined} />
        <button type="button" aria-controls="confirm-password"
          aria-label={visible ? "Hide confirmation" : "Show confirmation"}
          onClick={() => setVisible(!visible)}>{visible ? "Hide" : "Show"}</button>
      </div>
      {mismatch && <p id="password-mismatch" role="alert">Passwords do not match.</p>}
    </>
  );
}
