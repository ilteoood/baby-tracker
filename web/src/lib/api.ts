import { getDeviceId } from "./deviceId";
import type {
	AppConfig,
	BabyEvent,
	DevLinkResponse,
	EventPatch,
	Family,
	Me,
	Member,
	NewEvent,
} from "./types";

export class ApiError extends Error {
	readonly status: number;
	readonly code: string;

	constructor(status: number, code: string, message: string) {
		super(message);
		this.name = "ApiError";
		this.status = status;
		this.code = code;
	}

	get isNetworkFailure(): boolean {
		return this.status === 0;
	}
}

type UnauthorizedListener = () => void;

let unauthorizedListener: UnauthorizedListener | null = null;

export const onUnauthorized = (listener: UnauthorizedListener | null): void => {
	unauthorizedListener = listener;
};

interface ErrorBody {
	error?: string;
	message?: string;
}

const readErrorBody = async (response: Response): Promise<ErrorBody> => {
	try {
		return (await response.json()) as ErrorBody;
	} catch {
		return {};
	}
};

const request = async <T>(
	method: string,
	path: string,
	body?: unknown,
): Promise<T> => {
	const headers: Record<string, string> = { "X-Device-Id": getDeviceId() };
	if (body !== undefined) headers["Content-Type"] = "application/json";

	let response: Response;
	try {
		response = await fetch(path, {
			method,
			headers,
			body: body === undefined ? undefined : JSON.stringify(body),
		});
	} catch {
		throw new ApiError(0, "network", "Network request failed");
	}

	if (!response.ok) {
		const errorBody = await readErrorBody(response);
		if (response.status === 401) unauthorizedListener?.();
		throw new ApiError(
			response.status,
			errorBody.error ?? "unknown",
			errorBody.message ?? response.statusText,
		);
	}

	return (await response.json()) as T;
};

export interface EventsQuery {
	from?: number;
	to?: number;
	before?: number;
	beforeId?: string;
	limit?: number;
}

export const buildEventsPath = (query: EventsQuery): string => {
	const params = new URLSearchParams();
	for (const [name, value] of Object.entries(query)) {
		if (value !== undefined) params.set(name, String(value));
	}
	const search = params.toString();
	return search ? `/api/events?${search}` : "/api/events";
};

export const api = {
	getConfig: () => request<AppConfig>("GET", "/api/config"),
	requestLogin: (email: string) =>
		request<DevLinkResponse>("POST", "/api/auth/request", { email }),
	logout: () => request<{ ok: boolean }>("POST", "/api/auth/logout"),
	getMe: () => request<Me>("GET", "/api/me"),
	updateMe: (name: string) =>
		request<{ user: Member }>("PATCH", "/api/me", { name }),
	updateBaby: (name: string, birthDate: string | null) =>
		request<{ family: Family }>("PUT", "/api/family/baby", { name, birthDate }),
	inviteParent: (email: string) =>
		request<DevLinkResponse>("POST", "/api/family/invite", { email }),
	listEvents: async (query: EventsQuery) =>
		(await request<{ events: BabyEvent[] }>("GET", buildEventsPath(query)))
			.events,
	listActiveEvents: async () =>
		(await request<{ events: BabyEvent[] }>("GET", "/api/events/active"))
			.events,
	createEvent: (event: NewEvent) =>
		request<BabyEvent>("POST", "/api/events", event),
	updateEvent: (id: string, patch: EventPatch) =>
		request<BabyEvent>("PATCH", `/api/events/${encodeURIComponent(id)}`, patch),
	deleteEvent: (id: string) =>
		request<{ ok: boolean }>("DELETE", `/api/events/${encodeURIComponent(id)}`),
	subscribePush: (subscription: PushSubscriptionPayload) =>
		request<{ ok: boolean }>("POST", "/api/push/subscribe", subscription),
	unsubscribePush: (endpoint: string) =>
		request<{ ok: boolean }>("DELETE", "/api/push/subscribe", { endpoint }),
};

export interface PushSubscriptionPayload {
	endpoint: string;
	keys: { p256dh: string; auth: string };
	lang: string;
}
