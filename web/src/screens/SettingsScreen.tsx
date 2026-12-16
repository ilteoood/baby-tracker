import { AccountCard } from "../components/settings/AccountCard";
import { BabyCard } from "../components/settings/BabyCard";
import { FamilyCard } from "../components/settings/FamilyCard";
import { NotificationsCard } from "../components/settings/NotificationsCard";
import { PreferencesCard } from "../components/settings/PreferencesCard";
import { ProfileCard } from "../components/settings/ProfileCard";
import { useI18n } from "../state/I18nProvider";

export function SettingsScreen() {
	const { t } = useI18n();
	return (
		<main className="screen">
			<h1 className="screen-title">{t("settings.title")}</h1>
			<BabyCard />
			<ProfileCard />
			<FamilyCard />
			<NotificationsCard />
			<PreferencesCard />
			<AccountCard />
		</main>
	);
}
