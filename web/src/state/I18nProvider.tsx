import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react";
import {
	type Language,
	loadInitialLanguage,
	localeFor,
	type PluralBase,
	type TranslationVars,
	translate,
	translatePlural,
} from "../lib/i18n";
import { STORAGE_KEYS, writeStorage } from "../lib/storage";
import type { TranslationKey } from "../locales/it";

export type Translate = (key: TranslationKey, vars?: TranslationVars) => string;
export type TranslatePlural = (
	base: PluralBase,
	count: number,
	vars?: TranslationVars,
) => string;

interface I18nValue {
	language: Language;
	locale: string;
	t: Translate;
	tp: TranslatePlural;
	setLanguage: (language: Language) => void;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
	const [language, setLanguageState] = useState<Language>(loadInitialLanguage);

	useEffect(() => {
		document.documentElement.lang = language;
	}, [language]);

	const setLanguage = useCallback((next: Language) => {
		writeStorage(STORAGE_KEYS.language, next);
		setLanguageState(next);
	}, []);

	const value = useMemo<I18nValue>(
		() => ({
			language,
			locale: localeFor(language),
			t: (key, vars) => translate(language, key, vars),
			tp: (base, count, vars) => translatePlural(language, base, count, vars),
			setLanguage,
		}),
		[language, setLanguage],
	);

	return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
	const value = useContext(I18nContext);
	if (!value) throw new Error("useI18n must be used inside I18nProvider");
	return value;
}
