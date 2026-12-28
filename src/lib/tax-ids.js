// Indian tax identifiers: format rules shared by server validation and UI hints.
export const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** The 15th character of a GSTIN is a base-36 check digit, which catches almost every typing mistake. */
export function isGstin(v) {
  if (!GSTIN.test(v)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const n = DIGITS.indexOf(v[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(n / 36) + (n % 36);
  }
  return DIGITS[(36 - (sum % 36)) % 36] === v[14];
}

/** Characters 3 to 12 of a GSTIN are the holder's PAN. */
export const panOfGstin = (gstin) => gstin.slice(2, 12);
export const maskPan = (pan) => (pan ? `••••••${pan.slice(-4)}` : null);
