import { readStorage, STORAGE_KEYS, writeStorage } from "./storage";

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_PREFERENCES: readonly ThemePreference[] = [
	"system",
	"light",
	"dark",
];

const THEME_COLORS: Record<ResolvedTheme, string> = {
	light: "#FAF6EF",
	dark: "#1D211C",
};
const DARK_QUERY = "(prefers-color-scheme: dark)";

export const isThemePreference = (
	value: string | null,
): value is ThemePreference =>
	value === "system" || value === "light" || value === "dark";

export const loadThemePreference = (): ThemePreference => {
	const stored = readStorage(STORAGE_KEYS.theme);
	return isThemePreference(stored) ? stored : "system";
};

export const resolveTheme = (
	preference: ThemePreference,
	systemPrefersDark: boolean,
): ResolvedTheme => {
	if (preference === "system") return systemPrefersDark ? "dark" : "light";
	return preference;
};

const applyTheme = (preference: ThemePreference): void => {
	const resolved = resolveTheme(
		preference,
		window.matchMedia(DARK_QUERY).matches,
	);
	document.documentElement.dataset.theme = resolved;
	document
		.querySelector('meta[name="theme-color"]')
		?.setAttribute("content", THEME_COLORS[resolved]);
};

export const setThemePreference = (preference: ThemePreference): void => {
	writeStorage(STORAGE_KEYS.theme, preference);
	applyTheme(preference);
};

export const initTheme = (): void => {
	applyTheme(loadThemePreference());
	window
		.matchMedia(DARK_QUERY)
		.addEventListener("change", () => applyTheme(loadThemePreference()));
};
