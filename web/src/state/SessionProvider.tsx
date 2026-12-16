import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react";
import { ApiError, api, onUnauthorized } from "../lib/api";
import { disablePush } from "../lib/push";
import type { Family, Me, Member } from "../lib/types";

export type SessionStatus = "loading" | "anonymous" | "ready" | "error";
export type AuthErrorCode = "invalid" | "not_invited";

interface SessionValue {
	status: SessionStatus;
	me: Me | null;
	authError: AuthErrorCode | null;
	reload: () => Promise<void>;
	applyUser: (user: Member) => void;
	applyFamily: (family: Family) => void;
	logout: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

const readAuthErrorFromUrl = (): AuthErrorCode | null => {
	const params = new URLSearchParams(window.location.search);
	const code = params.get("auth_error");
	return code === "invalid" || code === "not_invited" ? code : null;
};

const stripAuthParamsFromUrl = (): void => {
	const url = new URL(window.location.href);
	if (!url.searchParams.has("auth_error") && !url.searchParams.has("welcome"))
		return;
	url.searchParams.delete("auth_error");
	url.searchParams.delete("welcome");
	window.history.replaceState(
		null,
		"",
		`${url.pathname}${url.search}${url.hash}`,
	);
};

export function SessionProvider({ children }: { children: ReactNode }) {
	const [status, setStatus] = useState<SessionStatus>("loading");
	const [me, setMe] = useState<Me | null>(null);
	const [authError] = useState<AuthErrorCode | null>(readAuthErrorFromUrl);

	const reload = useCallback(async () => {
		try {
			setMe(await api.getMe());
			setStatus("ready");
		} catch (error) {
			if (error instanceof ApiError && error.status === 401) {
				setMe(null);
				setStatus("anonymous");
			} else {
				setStatus((current) => (current === "ready" ? "ready" : "error"));
			}
		}
	}, []);

	useEffect(() => {
		stripAuthParamsFromUrl();
		onUnauthorized(() => {
			setMe(null);
			setStatus("anonymous");
		});
		void reload();
		return () => onUnauthorized(null);
	}, [reload]);

	const applyUser = useCallback((user: Member) => {
		setMe((current) => (current ? { ...current, user } : current));
	}, []);

	const applyFamily = useCallback((family: Family) => {
		setMe((current) => (current ? { ...current, family } : current));
	}, []);

	const logout = useCallback(async () => {
		await disablePush().catch(() => undefined);
		await api.logout();
		setMe(null);
		setStatus("anonymous");
	}, []);

	const value = useMemo(
		() => ({ status, me, authError, reload, applyUser, applyFamily, logout }),
		[status, me, authError, reload, applyUser, applyFamily, logout],
	);

	return (
		<SessionContext.Provider value={value}>{children}</SessionContext.Provider>
	);
}

export function useSession(): SessionValue {
	const value = useContext(SessionContext);
	if (!value) throw new Error("useSession must be used inside SessionProvider");
	return value;
}

export function useAuthenticatedSession(): SessionValue & { me: Me } {
	const session = useSession();
	if (!session.me) throw new Error("Authenticated session required");
	return { ...session, me: session.me };
}
