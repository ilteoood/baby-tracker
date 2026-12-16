import { Bell, BellOff } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import {
	detectPushState,
	disablePush,
	enablePush,
	type PushState,
} from "../../lib/push";
import type { TranslationKey } from "../../locales/it";
import { useI18n } from "../../state/I18nProvider";
import { useToast } from "../../state/ToastProvider";

const STATE_MESSAGES: Partial<Record<PushState, TranslationKey>> = {
	enabled: "settings.notificationsEnabled",
	denied: "settings.notificationsDenied",
	unsupported: "settings.notificationsUnsupported",
	unavailable: "settings.notificationsUnavailable",
};

export function NotificationsCard() {
	const { t, language } = useI18n();
	const toast = useToast();
	const [vapidPublicKey, setVapidPublicKey] = useState("");
	const [pushState, setPushState] = useState<PushState | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		let cancelled = false;
		const load = async () => {
			const config = await api.getConfig().catch(() => null);
			const key = config?.vapidPublicKey ?? "";
			const state = await detectPushState(key);
			if (cancelled) return;
			setVapidPublicKey(key);
			setPushState(state);
		};
		void load();
		return () => {
			cancelled = true;
		};
	}, []);

	const toggle = async () => {
		setBusy(true);
		try {
			setPushState(
				pushState === "enabled"
					? await disablePush()
					: await enablePush(vapidPublicKey, language),
			);
		} catch {
			toast.push({ message: t("settings.notificationsError"), tone: "error" });
		} finally {
			setBusy(false);
		}
	};

	const canToggle = pushState === "enabled" || pushState === "disabled";
	const messageKey = pushState ? STATE_MESSAGES[pushState] : undefined;

	return (
		<section className="card settings-card">
			<h2 className="card-title">{t("settings.notificationsTitle")}</h2>
			<p className="muted-note">{t("settings.notificationsIntro")}</p>
			{messageKey && (
				<p className="status-note" data-state={pushState}>
					{t(messageKey)}
				</p>
			)}
			{canToggle && (
				<button
					type="button"
					className={
						pushState === "enabled"
							? "button button-secondary"
							: "button button-primary"
					}
					disabled={busy}
					onClick={() => void toggle()}
				>
					{pushState === "enabled" ? (
						<BellOff size={22} strokeWidth={2.4} aria-hidden="true" />
					) : (
						<Bell size={22} strokeWidth={2.4} aria-hidden="true" />
					)}
					{pushState === "enabled"
						? t("settings.notificationsDisable")
						: t("settings.notificationsEnable")}
				</button>
			)}
		</section>
	);
}
