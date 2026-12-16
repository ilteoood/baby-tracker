export const STORAGE_KEYS = {
	language: "aurora_lang",
	deviceId: "aurora_device_id",
	theme: "aurora_theme",
} as const;

export const readStorage = (key: string): string | null => {
	try {
		return window.localStorage.getItem(key);
	} catch {
		return null;
	}
};

export const writeStorage = (key: string, value: string): void => {
	try {
		window.localStorage.setItem(key, value);
	} catch {
		return;
	}
};
