export type EventKind =
	| "feed"
	| "diaper"
	| "sleep"
	| "medicine"
	| "temperature"
	| "growth"
	| "pumping"
	| "bath"
	| "milestone"
	| "note";

export type FeedSubtype = "breast_left" | "breast_right" | "bottle" | "solids";
export type DiaperSubtype = "pee" | "poop" | "mixed";
export type PumpingSubtype = "left" | "right" | "both";

export interface EventData {
	amountMl?: number;
	food?: string;
	name?: string;
	dose?: string;
	celsius?: number;
	weightGrams?: number;
	heightMm?: number;
	headMm?: number;
}

export interface BabyEvent {
	id: string;
	kind: EventKind;
	subtype: string | null;
	startedAt: number;
	endedAt: number | null;
	data: EventData;
	note: string;
	authorName: string;
	createdAt: number;
	updatedAt: number;
}

export interface NewEvent {
	kind: EventKind;
	subtype?: string;
	startedAt: number;
	endedAt: number | null;
	data?: EventData;
	note?: string;
}

export type EventPatch = Partial<Omit<NewEvent, "kind">>;

export interface Member {
	id: string;
	email: string;
	name: string;
}

export interface Family {
	babyName: string;
	birthDate: string | null;
	members: Member[];
	invites: string[];
}

export interface Me {
	user: Member;
	family: Family;
}

export interface AppConfig {
	appName: string;
	vapidPublicKey: string;
	devMode: boolean;
}

export interface DevLinkResponse {
	ok: boolean;
	devLink?: string;
}

export const isOpenTimer = (event: BabyEvent): boolean =>
	event.endedAt === null;
