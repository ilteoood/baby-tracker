import type { LucideIcon } from "lucide-react";
import { Droplets, Leaf, Milk, Moon, Plus, Sun } from "lucide-react";
import { useEvents } from "../state/EventsProvider";
import { useI18n } from "../state/I18nProvider";
import { useEventActions } from "../state/useEventActions";

interface ActionGridProps {
	onOpenFeed: () => void;
	onOpenExtras: () => void;
}

interface TileProps {
	tone: "feed" | "pee" | "poop" | "sleep";
	icon: LucideIcon;
	label: string;
	onClick: () => void;
	active?: boolean;
}

function Tile({ tone, icon: Icon, label, onClick, active }: TileProps) {
	return (
		<button
			type="button"
			className="tile"
			data-tone={tone}
			data-active={active}
			onClick={onClick}
		>
			<span className="tile-icon" aria-hidden="true">
				<Icon size={30} strokeWidth={2.2} />
			</span>
			<span className="tile-label">{label}</span>
		</button>
	);
}

export function ActionGrid({ onOpenFeed, onOpenExtras }: ActionGridProps) {
	const { t } = useI18n();
	const { activeEvents } = useEvents();
	const { logMoment, startTimer, stopActive } = useEventActions();
	const activeSleep = activeEvents.find((event) => event.kind === "sleep");

	const toggleSleep = () => {
		if (activeSleep) void stopActive(activeSleep);
		else startTimer({ kind: "sleep" });
	};

	return (
		<section className="action-grid" aria-label={t("nav.today")}>
			<Tile
				tone="feed"
				icon={Milk}
				label={t("tile.feed")}
				onClick={onOpenFeed}
			/>
			<Tile
				tone="pee"
				icon={Droplets}
				label={t("tile.pee")}
				onClick={() =>
					logMoment({ kind: "diaper", subtype: "pee" }, { withNowSuffix: true })
				}
			/>
			<Tile
				tone="poop"
				icon={Leaf}
				label={t("tile.poop")}
				onClick={() =>
					logMoment(
						{ kind: "diaper", subtype: "poop" },
						{ withNowSuffix: true },
					)
				}
			/>
			<Tile
				tone="sleep"
				icon={activeSleep ? Sun : Moon}
				label={activeSleep ? t("tile.sleepStop") : t("tile.sleep")}
				onClick={toggleSleep}
				active={Boolean(activeSleep)}
			/>
			<button type="button" className="tile-wide" onClick={onOpenExtras}>
				<Plus size={24} strokeWidth={2.6} aria-hidden="true" />
				{t("tile.other")}
			</button>
		</section>
	);
}
