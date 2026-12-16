import type { LucideIcon } from "lucide-react";
import { BarChart3, Home, Settings } from "lucide-react";
import type { TranslationKey } from "../locales/it";
import { useI18n } from "../state/I18nProvider";

export type TabId = "today" | "stats" | "settings";

const TABS: { id: TabId; icon: LucideIcon; labelKey: TranslationKey }[] = [
	{ id: "today", icon: Home, labelKey: "nav.today" },
	{ id: "stats", icon: BarChart3, labelKey: "nav.stats" },
	{ id: "settings", icon: Settings, labelKey: "nav.settings" },
];

interface BottomNavProps {
	active: TabId;
	onSelect: (tab: TabId) => void;
}

export function BottomNav({ active, onSelect }: BottomNavProps) {
	const { t } = useI18n();
	return (
		<nav className="bottom-nav" aria-label={t("nav.label")}>
			{TABS.map(({ id, icon: Icon, labelKey }) => (
				<button
					key={id}
					type="button"
					className="nav-item"
					aria-current={id === active ? "page" : undefined}
					onClick={() => onSelect(id)}
				>
					<Icon
						size={24}
						strokeWidth={id === active ? 2.6 : 2}
						aria-hidden="true"
					/>
					<span>{t(labelKey)}</span>
				</button>
			))}
		</nav>
	);
}
