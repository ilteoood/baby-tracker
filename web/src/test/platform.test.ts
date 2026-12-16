import { describe, expect, it } from "vitest";
import { generateDeviceId } from "../lib/deviceId";
import { urlBase64ToUint8Array } from "../lib/push";
import { resolveTheme } from "../lib/theme";

describe("urlBase64ToUint8Array", () => {
	it("decodes url-safe base64 without padding", () => {
		expect(Array.from(urlBase64ToUint8Array("AQID"))).toEqual([1, 2, 3]);
		expect(Array.from(urlBase64ToUint8Array("-_8"))).toEqual([251, 255]);
	});
});

describe("generateDeviceId", () => {
	it("creates distinct lowercase hex ids of at least 32 characters", () => {
		const first = generateDeviceId();
		expect(first).toMatch(/^[0-9a-f]{32,}$/);
		expect(generateDeviceId()).not.toBe(first);
	});
});

describe("resolveTheme", () => {
	it("follows the system only when no explicit choice exists", () => {
		expect(resolveTheme("system", true)).toBe("dark");
		expect(resolveTheme("system", false)).toBe("light");
		expect(resolveTheme("light", true)).toBe("light");
		expect(resolveTheme("dark", false)).toBe("dark");
	});
});
