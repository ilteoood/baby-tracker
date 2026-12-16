import { en } from "../locales/en";
import { it, type TranslationKey } from "../locales/it";
import { readStorage, STORAGE_KEYS } from "./storage";

export type Language = "it" | "en";
export type TranslationVars = Record<string, string | number>;
export type PluralBase = TranslationKey extends infer Key
	? Key extends `${infer Base}_other`
		? Base
		: never
	: never;

export const LANGUAGES: readonly Language[] = ["it", "en"];

const DICTIONARIES: Record<Language, Record<TranslationKey, string>> = {
	it,
	en,
};
const LOCALES: Record<Language, string> = { it: "it-IT", en: "en-GB" };

export const isLanguage = (value: string | null): value is Language =>
	value === "it" || value === "en";

export const detectLanguage = (
	stored: string | null,
	browserLanguage: string,
): Language => {
	if (isLanguage(stored)) return stored;
	return browserLanguage.toLowerCase().startsWith("it") ? "it" : "en";
};

export const loadInitialLanguage = (): Language =>
	detectLanguage(
		readStorage(STORAGE_KEYS.language),
		navigator.language ?? "en",
	);

export const localeFor = (language: Language): string => LOCALES[language];

export const interpolate = (
	template: string,
	vars: TranslationVars = {},
): string =>
	template.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
		name in vars ? String(vars[name]) : placeholder,
	);

export const translate = (
	language: Language,
	key: TranslationKey,
	vars?: TranslationVars,
): string => interpolate(DICTIONARIES[language][key] ?? key, vars);

export const translatePlural = (
	language: Language,
	base: PluralBase,
	count: number,
	vars: TranslationVars = {},
): string => {
	const category = new Intl.PluralRules(localeFor(language)).select(count);
	const suffix = category === "one" ? "one" : "other";
	return translate(language, `${base}_${suffix}` as TranslationKey, {
		...vars,
		count,
	});
};
