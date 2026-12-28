import { istDate } from "./dates.js";

// India's financial year runs from 1 April to 31 March and is written 2025-26.
const label = (start) => `${start}-${String((start + 1) % 100).padStart(2, "0")}`;

/** The year (as a number) in which the current financial year started. */
export function currentFyStart(now = new Date()) {
  const [y, m] = istDate(now).split("-").map(Number);
  return m >= 4 ? y : y - 1;
}
/** The financial years people can choose, newest first: the one in progress and the three before it. */
export const financialYears = (now = new Date()) =>
  [0, 1, 2, 3].map((back) => label(currentFyStart(now) - back));
