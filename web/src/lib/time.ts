export const SECOND_MS = 1000;
export const MINUTE_MS = 60 * SECOND_MS;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

const pad = (value: number): string => String(value).padStart(2, "0");

export const formatDuration = (milliseconds: number): string => {
	const totalSeconds = Math.max(0, Math.floor(milliseconds / SECOND_MS));
	if (totalSeconds < 60) return `${totalSeconds}s`;
	const totalMinutes = Math.floor(totalSeconds / 60);
	if (totalMinutes < 60) return `${totalMinutes} min`;
	const hours = Math.floor(totalMinutes / 60);
	const minutes = totalMinutes % 60;
	return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
};

export const formatClock = (milliseconds: number): string => {
	const totalSeconds = Math.max(0, Math.floor(milliseconds / SECOND_MS));
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
};

export const startOfDay = (timestamp: number): number => {
	const date = new Date(timestamp);
	date.setHours(0, 0, 0, 0);
	return date.getTime();
};

export const addDays = (timestamp: number, days: number): number => {
	const date = new Date(timestamp);
	date.setDate(date.getDate() + days);
	return date.getTime();
};

export const toDateInputValue = (timestamp: number): string => {
	const date = new Date(timestamp);
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export const toDatetimeLocalValue = (timestamp: number): string =>
	`${toDateInputValue(timestamp)}T${pad(new Date(timestamp).getHours())}:${pad(new Date(timestamp).getMinutes())}`;

export const fromDatetimeLocalValue = (value: string): number | null => {
	const parsed = new Date(value).getTime();
	return Number.isNaN(parsed) ? null : parsed;
};

export const parseDateInputValue = (value: string): Date | null => {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	if (!match) return null;
	return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
};

export const formatClockTime = (timestamp: number, locale: string): string =>
	new Intl.DateTimeFormat(locale, {
		hour: "2-digit",
		minute: "2-digit",
	}).format(timestamp);

export const formatLongDate = (timestamp: number, locale: string): string =>
	new Intl.DateTimeFormat(locale, {
		weekday: "long",
		day: "numeric",
		month: "long",
	}).format(timestamp);

export const formatWeekdayShort = (timestamp: number, locale: string): string =>
	new Intl.DateTimeFormat(locale, { weekday: "short" }).format(timestamp);

export interface AgeParts {
	unit: "days" | "weeks" | "months";
	count: number;
}

export const computeAge = (birthDate: string, now: number): AgeParts | null => {
	const birth = parseDateInputValue(birthDate);
	if (!birth) return null;
	const today = new Date(startOfDay(now));
	if (birth.getTime() > today.getTime()) return null;
	const monthsElapsed =
		(today.getFullYear() - birth.getFullYear()) * 12 +
		(today.getMonth() - birth.getMonth()) -
		(today.getDate() < birth.getDate() ? 1 : 0);
	if (monthsElapsed >= 2) return { unit: "months", count: monthsElapsed };
	const daysElapsed = Math.round((today.getTime() - birth.getTime()) / DAY_MS);
	if (daysElapsed >= 14)
		return { unit: "weeks", count: Math.floor(daysElapsed / 7) };
	return { unit: "days", count: daysElapsed };
};

export type DayRelation = "today" | "yesterday" | "other";

export const classifyDay = (dayStart: number, now: number): DayRelation => {
	const todayStart = startOfDay(now);
	if (dayStart === todayStart) return "today";
	if (dayStart === startOfDay(addDays(todayStart, -1))) return "yesterday";
	return "other";
};
