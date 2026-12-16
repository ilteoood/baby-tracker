import { useState } from "react";
import type { Language } from "../../lib/i18n";
import {
	loadThemePreference,
	setThemePreference,
	type ThemePreference,
} from "../../lib/theme";
import { useI18n } from "../../state/I18nProvider";
import { Segmented } from "../Segmented";

export function PreferencesCard() {
	const { t, language, setLanguage } = useI18n();
	const [theme, setTheme] = useState<ThemePreference>(loadThemePreference);

	const changeTheme = (next: ThemePreference) => {
		setThemePreference(next);
		setTheme(next);
	};

	return (
		<section className="card settings-card">
			<h2 className="card-title">{t("settings.languageTitle")}</h2>
			<Segmented<Language>
				label={t("settings.languageTitle")}
				value={language}
				options={[
					{ value: "it", label: t("settings.languageIt") },
					{ value: "en", label: t("settings.languageEn") },
				]}
				onChange={setLanguage}
			/>
			<h2 className="card-title">{t("settings.themeTitle")}</h2>
			<Segmented<ThemePreference>
				label={t("settings.themeTitle")}
				value={theme}
				options={[
					{ value: "system", label: t("settings.themeSystem") },
					{ value: "light", label: t("settings.themeLight") },
					{ value: "dark", label: t("settings.themeDark") },
				]}
				onChange={changeTheme}
			/>
		</section>
	);
}
