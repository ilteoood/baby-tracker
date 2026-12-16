import { useEffect, useState } from "react";
import { AuroraMark } from "./components/AuroraMark";
import { BottomNav, type TabId } from "./components/BottomNav";
import { OnboardingSheet } from "./components/OnboardingSheet";
import { Toaster } from "./components/Toaster";
import { resyncPush } from "./lib/push";
import { AuthScreen } from "./screens/AuthScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { StatsScreen } from "./screens/StatsScreen";
import { TodayScreen } from "./screens/TodayScreen";
import { EditorProvider } from "./state/EditorProvider";
import { EventsProvider } from "./state/EventsProvider";
import { I18nProvider, useI18n } from "./state/I18nProvider";
import {
	SessionProvider,
	useAuthenticatedSession,
	useSession,
} from "./state/SessionProvider";
import { ToastProvider } from "./state/ToastProvider";

function CenteredMessage({ children }: { children: React.ReactNode }) {
	return (
		<main className="auth-screen">
			<AuroraMark size={72} />
			{children}
		</main>
	);
}

function TrackerApp() {
	const { me } = useAuthenticatedSession();
	const { language } = useI18n();
	const [tab, setTab] = useState<TabId>("today");

	useEffect(() => {
		void resyncPush(language).catch(() => undefined);
	}, [language]);

	return (
		<EventsProvider>
			<EditorProvider>
				{tab === "today" && <TodayScreen />}
				{tab === "stats" && <StatsScreen />}
				{tab === "settings" && <SettingsScreen />}
				<BottomNav active={tab} onSelect={setTab} />
				{!me.family.babyName && <OnboardingSheet />}
			</EditorProvider>
		</EventsProvider>
	);
}

function Gate() {
	const { t } = useI18n();
	const { status, reload } = useSession();

	if (status === "loading") {
		return (
			<CenteredMessage>
				<p className="muted-note">{t("common.loading")}</p>
			</CenteredMessage>
		);
	}
	if (status === "error") {
		return (
			<CenteredMessage>
				<h1 className="auth-brand">{t("session.errorTitle")}</h1>
				<p className="muted-note">{t("session.errorBody")}</p>
				<button
					type="button"
					className="button button-primary"
					onClick={() => void reload()}
				>
					{t("common.retry")}
				</button>
			</CenteredMessage>
		);
	}
	if (status === "anonymous") return <AuthScreen />;
	return <TrackerApp />;
}

export function App() {
	return (
		<I18nProvider>
			<ToastProvider>
				<SessionProvider>
					<Gate />
					<Toaster />
				</SessionProvider>
			</ToastProvider>
		</I18nProvider>
	);
}
