// Request-time date helpers, kept out of components (React lint forbids impure calls during render).
export const now = () => new Date();
export const daysFromNow = (n) => new Date(Date.now() + n * 86400_000);

const IST = 330 * 60_000;
/** Calendar date in India as YYYY-MM-DD, the value format of <input type="date">. */
export const istDate = (d) => (d ? new Date(+new Date(d) + IST).toISOString().slice(0, 10) : "");
/** A deadline lasts until the end of its day in India, so nothing is overdue on the day it is due. */
export const endOfDay = (day) => new Date(`${day}T23:59:59.000+05:30`);

/** Date and time in India as YYYY-MM-DDTHH:mm, the value format of <input type="datetime-local">. */
export const istInput = (d) => (d ? new Date(+new Date(d) + IST).toISOString().slice(0, 16) : "");
/** The reverse. Every time on screen is India time, so what is typed is read as India time too. */
export const fromIstInput = (v) => (v ? new Date(`${v.slice(0, 16)}:00+05:30`) : undefined);
