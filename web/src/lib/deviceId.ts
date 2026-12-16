import { readStorage, STORAGE_KEYS, writeStorage } from "./storage";

const DEVICE_ID_BYTES = 16;
const MIN_DEVICE_ID_LENGTH = 32;

export const generateDeviceId = (): string => {
	const bytes = crypto.getRandomValues(new Uint8Array(DEVICE_ID_BYTES));
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
		"",
	);
};

let memoizedDeviceId: string | null = null;

export const getDeviceId = (): string => {
	if (memoizedDeviceId) return memoizedDeviceId;
	const stored = readStorage(STORAGE_KEYS.deviceId);
	if (stored && stored.length >= MIN_DEVICE_ID_LENGTH) {
		memoizedDeviceId = stored;
		return stored;
	}
	memoizedDeviceId = generateDeviceId();
	writeStorage(STORAGE_KEYS.deviceId, memoizedDeviceId);
	return memoizedDeviceId;
};
