// ============================================================
// BORN CARE — ASIA/KOLKATA DATE, TIME & AGE UTILITIES
// All operational dates and times use Asia/Kolkata (IST, UTC+05:30).
// ============================================================

export const OPERATIONAL_TIMEZONE = "Asia/Kolkata";

const kolkataDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: OPERATIONAL_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const kolkataTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: OPERATIONAL_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const kolkataDisplayFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: OPERATIONAL_TIMEZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

export function getTodayKolkataDate(): string {
  return kolkataDateFormatter.format(new Date());
}

export function getCurrentKolkataTimeHHMM(): string {
  return kolkataTimeFormatter.format(new Date());
}

export function formatKolkataTimestamp(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return String(isoOrDate);
  return `${kolkataDisplayFormatter.format(date)} IST`;
}

export function isValidIsoDate(value: string | null | undefined): boolean {
  if (!value) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function isValidTimeHHMM(value: string | null | undefined): boolean {
  if (!value) return false;
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function calculateAgeYears(
  dob: string | null | undefined,
  referenceDate: string = getTodayKolkataDate()
): number | null {
  if (!dob || !isValidIsoDate(dob) || !isValidIsoDate(referenceDate)) return null;
  const [by, bm, bd] = dob.split("-").map(Number);
  const [ry, rm, rd] = referenceDate.split("-").map(Number);
  let age = ry - by;
  if (rm < bm || (rm === bm && rd < bd)) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

export function parseTimeToMinutes(hhmm: string | null | undefined): number | null {
  if (!isValidTimeHHMM(hhmm)) return null;
  const [h, m] = hhmm!.split(":").map(Number);
  return h * 60 + m;
}

export function computeTimeTrackingFlags(params: {
  checkInTime: string | null | undefined;
  checkOutTime: string | null | undefined;
  scheduledStartTime: string | null | undefined;
  scheduledEndTime: string | null | undefined;
  gracePeriodMinutes: number;
}): {
  isLateArrival: boolean;
  isEarlyDeparture: boolean;
  durationMinutes: number | null;
} {
  const inMins = parseTimeToMinutes(params.checkInTime);
  const outMins = parseTimeToMinutes(params.checkOutTime);
  const schedStart = parseTimeToMinutes(params.scheduledStartTime);
  const schedEnd = parseTimeToMinutes(params.scheduledEndTime);

  const isLateArrival =
    inMins !== null &&
    schedStart !== null &&
    inMins > schedStart + Math.max(0, params.gracePeriodMinutes);

  const isEarlyDeparture =
    outMins !== null && schedEnd !== null && outMins < schedEnd;

  const durationMinutes =
    inMins !== null && outMins !== null && outMins >= inMins
      ? outMins - inMins
      : null;

  return {
    isLateArrival,
    isEarlyDeparture,
    durationMinutes,
  };
}

export function getMonthRange(yearMonth: string): { start: string; end: string; daysInMonth: number } {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  if (!match) {
    const today = getTodayKolkataDate();
    return getMonthRange(today.slice(0, 7));
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, "0");
  const dd = String(daysInMonth).padStart(2, "0");
  return {
    start: `${year}-${mm}-01`,
    end: `${year}-${mm}-${dd}`,
    daysInMonth,
  };
}

export function addDaysIso(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}
