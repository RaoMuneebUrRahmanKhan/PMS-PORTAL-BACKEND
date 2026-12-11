export const DEFAULT_CLINIC_TIMEZONE = "Asia/Karachi";

export interface ScheduleWindow {
  isWorking: boolean;
  startTime: string; // "09:00"
  endTime: string; // "17:00"
  breakStartTime?: string | null;
  breakEndTime?: string | null;
  slotDurationMinutes: number;
}

export interface OccupiedInterval {
  id: string;
  appointmentCode?: string;
  patientName?: string;
  start: Date;
  end: Date;
}

export interface ComputedTimeSlot {
  startTime: string; // "09:00"
  endTime: string; // "09:30"
  startIso: string;
  endIso: string;
  status: "AVAILABLE" | "BOOKED" | "BREAK" | "ON_LEAVE";
  occupiedBy?: {
    id: string;
    appointmentCode?: string;
    patientName?: string;
  };
}

export function parseHHMM(hhmm: string): { hours: number; minutes: number } {
  const [h, m] = hhmm.split(":").map(Number);
  return { hours: h || 0, minutes: m || 0 };
}

export function formatHHMM(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function getZonedDateParts(
  date: Date,
  timeZone: string = DEFAULT_CLINIC_TIMEZONE
): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dayOfWeek: number;
} {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "short",
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const map = new Map<string, string>();
  for (const part of parts) {
    if (part.type !== "literal") {
      map.set(part.type, part.value);
    }
  }

  const rawHour = Number(map.get("hour") ?? "0");
  return {
    year: Number(map.get("year") ?? "1970"),
    month: Number(map.get("month") ?? "1"),
    day: Number(map.get("day") ?? "1"),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: Number(map.get("minute") ?? "0"),
    second: Number(map.get("second") ?? "0"),
    dayOfWeek: WEEKDAY_INDEX[map.get("weekday") ?? "Sun"] ?? 0,
  };
}

export function getDateKeyInTimeZone(
  date: Date,
  timeZone: string = DEFAULT_CLINIC_TIMEZONE
): string {
  const p = getZonedDateParts(date, timeZone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export function getTimeInMinutesInTimeZone(
  date: Date,
  timeZone: string = DEFAULT_CLINIC_TIMEZONE
): number {
  const p = getZonedDateParts(date, timeZone);
  return p.hour * 60 + p.minute;
}

export function getDayOfWeekInTimeZone(
  date: Date,
  timeZone: string = DEFAULT_CLINIC_TIMEZONE
): number {
  return getZonedDateParts(date, timeZone).dayOfWeek;
}

/**
 * Converts a clinic-local date ("YYYY-MM-DD") and minutes-since-midnight
 * in `timeZone` into an exact UTC Date, independent of server OS timezone.
 */
export function buildLocalDateTime(
  dateStr: string,
  totalMinutes: number,
  timeZone: string = DEFAULT_CLINIC_TIMEZONE
): Date {
  const [year, month, day] = dateStr.split("-").map(Number);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  // Initial UTC guess, then refine by comparing what `timeZone` displays for that instant
  const targetUtcMs = Date.UTC(year, month - 1, day, hours, minutes, 0, 0);
  const guess = new Date(targetUtcMs);
  const zoned = getZonedDateParts(guess, timeZone);
  const zonedAsUtcMs = Date.UTC(
    zoned.year,
    zoned.month - 1,
    zoned.day,
    zoned.hour,
    zoned.minute,
    zoned.second,
    0
  );
  const offsetMs = zonedAsUtcMs - targetUtcMs;
  return new Date(targetUtcMs - offsetMs);
}

export function getDayBoundsInTimeZone(
  dateStr: string,
  timeZone: string = DEFAULT_CLINIC_TIMEZONE
): { dayStart: Date; dayEnd: Date; dayOfWeek: number } {
  const dayStart = buildLocalDateTime(dateStr, 0, timeZone);
  const dayEnd = new Date(
    buildLocalDateTime(dateStr, 23 * 60 + 59, timeZone).getTime() + 59_999
  );
  const dayOfWeek = getDayOfWeekInTimeZone(dayStart, timeZone);
  return { dayStart, dayEnd, dayOfWeek };
}

export function generateDayTimeSlots(params: {
  dateStr: string; // YYYY-MM-DD
  timeZone?: string;
  schedule: ScheduleWindow | null;
  durationMinutes?: number;
  occupied: OccupiedInterval[];
  isOnLeave: boolean;
}): ComputedTimeSlot[] {
  const {
    dateStr,
    timeZone = DEFAULT_CLINIC_TIMEZONE,
    schedule,
    occupied,
    isOnLeave,
  } = params;
  if (!schedule || !schedule.isWorking) {
    return [];
  }

  const startParsed = parseHHMM(schedule.startTime);
  const endParsed = parseHHMM(schedule.endTime);
  const startMin = startParsed.hours * 60 + startParsed.minutes;
  const endMin = endParsed.hours * 60 + endParsed.minutes;

  const breakStartMin = schedule.breakStartTime
    ? (() => {
        const p = parseHHMM(schedule.breakStartTime!);
        return p.hours * 60 + p.minutes;
      })()
    : null;
  const breakEndMin = schedule.breakEndTime
    ? (() => {
        const p = parseHHMM(schedule.breakEndTime!);
        return p.hours * 60 + p.minutes;
      })()
    : null;

  const step = Math.max(10, schedule.slotDurationMinutes || 30);
  const duration = Math.max(10, params.durationMinutes || step);
  const slots: ComputedTimeSlot[] = [];

  for (let t = startMin; t + duration <= endMin; t += step) {
    const slotEnd = t + duration;
    const slotStartDate = buildLocalDateTime(dateStr, t, timeZone);
    const slotEndDate = buildLocalDateTime(dateStr, slotEnd, timeZone);

    const overlapsBreak =
      breakStartMin !== null &&
      breakEndMin !== null &&
      t < breakEndMin &&
      slotEnd > breakStartMin;

    const overlappingBooking = occupied.find(
      (b) => b.start < slotEndDate && b.end > slotStartDate
    );

    let status: ComputedTimeSlot["status"] = "AVAILABLE";
    if (isOnLeave) {
      status = "ON_LEAVE";
    } else if (overlapsBreak) {
      status = "BREAK";
    } else if (overlappingBooking) {
      status = "BOOKED";
    }

    slots.push({
      startTime: formatHHMM(t),
      endTime: formatHHMM(slotEnd),
      startIso: slotStartDate.toISOString(),
      endIso: slotEndDate.toISOString(),
      status,
      ...(overlappingBooking
        ? {
            occupiedBy: {
              id: overlappingBooking.id,
              appointmentCode: overlappingBooking.appointmentCode,
              patientName: overlappingBooking.patientName,
            },
          }
        : {}),
    });
  }

  return slots;
}
