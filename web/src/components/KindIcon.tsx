import type { LucideIcon } from "lucide-react";
import {
	Bath,
	Droplet,
	Droplets,
	FlaskConical,
	Heart,
	Leaf,
	Milk,
	Moon,
	Pill,
	Ruler,
	Star,
	StickyNote,
	Thermometer,
	Utensils,
} from "lucide-react";
import type { EventKind } from "../lib/types";

const ICON_BY_SUBTYPE: Record<string, LucideIcon> = {
	breast_left: Heart,
	breast_right: Heart,
	bottle: Milk,
	solids: Utensils,
	pee: Droplets,
	poop: Leaf,
	mixed: Droplet,
};

const ICON_BY_KIND: Record<EventKind, LucideIcon> = {
	feed: Milk,
	diaper: Droplets,
	sleep: Moon,
	medicine: Pill,
	temperature: Thermometer,
	growth: Ruler,
	pumping: FlaskConical,
	bath: Bath,
	milestone: Star,
	note: StickyNote,
};

export const iconFor = (kind: EventKind, subtype: string | null): LucideIcon =>
	(kind === "feed" || kind === "diaper") && subtype
		? (ICON_BY_SUBTYPE[subtype] ?? ICON_BY_KIND[kind])
		: ICON_BY_KIND[kind];

export const toneFor = (kind: EventKind, subtype: string | null): string => {
	if (kind === "feed" || kind === "pumping") return "feed";
	if (kind === "sleep") return "sleep";
	if (kind === "diaper") return subtype === "pee" ? "pee" : "poop";
	return "neutral";
};

interface KindIconProps {
	kind: EventKind;
	subtype: string | null;
	size?: number;
}

export function KindIcon({ kind, subtype, size = 22 }: KindIconProps) {
	const Icon = iconFor(kind, subtype);
	return (
		<span
			className="kind-icon"
			data-tone={toneFor(kind, subtype)}
			aria-hidden="true"
		>
			<Icon size={size} strokeWidth={2.2} />
		</span>
	);
}
