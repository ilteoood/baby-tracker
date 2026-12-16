import type { EventKind } from "./types";

const SUBTYPES_BY_KIND: Partial<Record<EventKind, readonly string[]>> = {
	feed: ["breast_left", "breast_right", "bottle", "solids"],
	diaper: ["pee", "poop", "mixed"],
	pumping: ["left", "right", "both"],
};

export const subtypesFor = (kind: EventKind): readonly string[] =>
	SUBTYPES_BY_KIND[kind] ?? [];
