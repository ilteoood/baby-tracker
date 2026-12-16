import { describe, expect, it } from "vitest";
import {
	detectLanguage,
	interpolate,
	translate,
	translatePlural,
} from "../lib/i18n";
import { en } from "../locales/en";
import { it as italian } from "../locales/it";

describe("dictionaries", () => {
	it("share exactly the same keys", () => {
		expect(Object.keys(en).sort()).toEqual(Object.keys(italian).sort());
	});

	it("use the same placeholders in both languages", () => {
		const placeholdersOf = (text: string) =>
			[...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
		for (const key of Object.keys(italian) as (keyof typeof italian)[]) {
			expect(placeholdersOf(en[key]), key).toEqual(
				placeholdersOf(italian[key]),
			);
		}
	});

	it("have no empty values", () => {
		for (const value of [...Object.values(en), ...Object.values(italian)]) {
			expect(value.trim()).not.toBe("");
		}
	});
});

describe("detectLanguage", () => {
	it("prefers a stored valid language", () => {
		expect(detectLanguage("en", "it-IT")).toBe("en");
		expect(detectLanguage("it", "en-US")).toBe("it");
	});

	it("falls back to the browser language", () => {
		expect(detectLanguage(null, "it-CH")).toBe("it");
		expect(detectLanguage("fr", "de-DE")).toBe("en");
	});
});

describe("interpolate and plurals", () => {
	it("replaces known placeholders and keeps unknown ones", () => {
		expect(interpolate("{a} and {b}", { a: 1 })).toBe("1 and {b}");
	});

	it("selects singular and plural forms", () => {
		expect(translatePlural("it", "age.days", 1)).toBe("1 giorno");
		expect(translatePlural("it", "age.days", 3)).toBe("3 giorni");
		expect(translatePlural("en", "age.weeks", 1)).toBe("1 week old");
		expect(translatePlural("en", "age.weeks", 5)).toBe("5 weeks old");
	});

	it("falls back to the key for unknown translations", () => {
		expect(translate("it", "subtype.unknown" as "subtype.bottle")).not.toBe("");
		expect(translate("en", "nope.nothing" as "subtype.bottle")).toBe(
			"nope.nothing",
		);
	});

	it("translates with variables", () => {
		expect(translate("it", "detail.ml", { amount: 90 })).toBe("90 ml");
	});
});
