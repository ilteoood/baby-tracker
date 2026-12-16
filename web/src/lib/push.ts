import { api } from "./api";

export type PushState =
	"unsupported" | "unavailable" | "denied" | "disabled" | "enabled";

export const urlBase64ToUint8Array = (
	base64Url: string,
): Uint8Array<ArrayBuffer> => {
	const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
	const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
	const raw = atob(base64);
	return Uint8Array.from(raw, (character) => character.charCodeAt(0));
};

export const isPushSupported = (): boolean =>
	"serviceWorker" in navigator &&
	"PushManager" in window &&
	"Notification" in window;

const SERVICE_WORKER_READY_TIMEOUT_MS = 10_000;

const getRegistration = async (): Promise<ServiceWorkerRegistration | null> =>
	(await navigator.serviceWorker.getRegistration()) ?? null;

const getActiveRegistration = async (): Promise<ServiceWorkerRegistration> => {
	if (!(await getRegistration())) throw new Error("Service worker missing");
	return Promise.race([
		navigator.serviceWorker.ready,
		new Promise<never>((_, reject) =>
			setTimeout(
				() => reject(new Error("Service worker not ready")),
				SERVICE_WORKER_READY_TIMEOUT_MS,
			),
		),
	]);
};

const getExistingSubscription = async (): Promise<PushSubscription | null> => {
	const registration = await getRegistration();
	return (await registration?.pushManager.getSubscription()) ?? null;
};

export const detectPushState = async (
	vapidPublicKey: string,
): Promise<PushState> => {
	if (!isPushSupported()) return "unsupported";
	if (!vapidPublicKey) return "unavailable";
	if (Notification.permission === "denied") return "denied";
	const subscription = await getExistingSubscription();
	return subscription && Notification.permission === "granted"
		? "enabled"
		: "disabled";
};

const toPayload = (subscription: PushSubscription, lang: string) => {
	const json = subscription.toJSON();
	return {
		endpoint: subscription.endpoint,
		keys: { p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" },
		lang,
	};
};

const subscribeBrowser = (
	registration: ServiceWorkerRegistration,
	vapidPublicKey: string,
): Promise<PushSubscription> =>
	registration.pushManager.subscribe({
		userVisibleOnly: true,
		applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
	});

const usesServerKey = (
	subscription: PushSubscription,
	vapidPublicKey: string,
): boolean => {
	const current = subscription.options.applicationServerKey;
	if (!current) return false;
	const expected = urlBase64ToUint8Array(vapidPublicKey);
	const currentBytes = new Uint8Array(current);
	return (
		currentBytes.length === expected.length &&
		currentBytes.every((byte, index) => byte === expected[index])
	);
};

export const enablePush = async (
	vapidPublicKey: string,
	lang: string,
): Promise<PushState> => {
	const permission = await Notification.requestPermission();
	if (permission !== "granted")
		return permission === "denied" ? "denied" : "disabled";
	const registration = await getActiveRegistration();
	const existing = await registration.pushManager.getSubscription();
	const subscription =
		existing ?? (await subscribeBrowser(registration, vapidPublicKey));
	try {
		await api.subscribePush(toPayload(subscription, lang));
	} catch (error) {
		if (!existing) await subscription.unsubscribe();
		throw error;
	}
	return "enabled";
};

export const disablePush = async (): Promise<PushState> => {
	if (!isPushSupported()) return "unsupported";
	const subscription = await getExistingSubscription();
	if (subscription) {
		await api.unsubscribePush(subscription.endpoint);
		await subscription.unsubscribe();
	}
	return "disabled";
};

export const resyncPush = async (lang: string): Promise<void> => {
	if (!isPushSupported() || Notification.permission !== "granted") return;
	const registration = await getRegistration();
	const existing = await registration?.pushManager.getSubscription();
	if (!registration || !existing) return;
	const { vapidPublicKey } = await api.getConfig();
	if (!vapidPublicKey) return;
	let subscription = existing;
	if (!usesServerKey(existing, vapidPublicKey)) {
		await api.unsubscribePush(existing.endpoint).catch(() => undefined);
		await existing.unsubscribe();
		subscription = await subscribeBrowser(registration, vapidPublicKey);
	}
	await api.subscribePush(toPayload(subscription, lang));
};
