/// <reference lib="webworker" />

import { precacheAndRoute } from "workbox-precaching";

declare const self: ServiceWorkerGlobalScope;

interface PushMessage {
	title?: string;
	body?: string;
	url?: string;
	tag?: string;
}

precacheAndRoute(self.__WB_MANIFEST, { ignoreURLParametersMatching: [/.*/] });

self.addEventListener("install", () => {
	void self.skipWaiting();
});

self.addEventListener("activate", (event) => {
	event.waitUntil(self.clients.claim());
});

const readPushMessage = (event: PushEvent): PushMessage => {
	try {
		return (event.data?.json() as PushMessage) ?? {};
	} catch {
		return { body: event.data?.text() };
	}
};

self.addEventListener("push", (event) => {
	const { title, body, url, tag } = readPushMessage(event);
	event.waitUntil(
		self.registration.showNotification(title ?? "Aurora", {
			body,
			tag,
			icon: "/icons/icon-192.png",
			badge: "/icons/badge-96.png",
			data: { url: url ?? "/" },
		}),
	);
});

const focusOrOpen = async (targetUrl: string): Promise<void> => {
	const target = new URL(targetUrl, self.location.origin);
	const windows = await self.clients.matchAll({
		type: "window",
		includeUncontrolled: true,
	});
	const existing = windows.find(
		(client) => new URL(client.url).origin === target.origin,
	);
	if (existing) {
		await existing.focus();
		return;
	}
	await self.clients.openWindow(target.href);
};

self.addEventListener("notificationclick", (event) => {
	event.notification.close();
	const url =
		(event.notification.data as { url?: string } | undefined)?.url ?? "/";
	event.waitUntil(focusOrOpen(url));
});
