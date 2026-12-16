import { LogOut } from "lucide-react";
import { useState } from "react";
import { useI18n } from "../../state/I18nProvider";
import { useAuthenticatedSession } from "../../state/SessionProvider";
import { useToast } from "../../state/ToastProvider";

export function AccountCard() {
	const { t } = useI18n();
	const toast = useToast();
	const { me, logout } = useAuthenticatedSession();
	const [loggingOut, setLoggingOut] = useState(false);

	const signOut = async () => {
		setLoggingOut(true);
		try {
			await logout();
		} catch {
			toast.push({ message: t("settings.logoutError"), tone: "error" });
			setLoggingOut(false);
		}
	};

	return (
		<section className="card settings-card">
			<h2 className="card-title">{t("settings.accountTitle")}</h2>
			<p className="account-email">
				<span className="muted-note">{t("settings.accountEmail")}</span>
				{me.user.email}
			</p>
			<button
				type="button"
				className="button button-ghost-danger"
				disabled={loggingOut}
				onClick={() => void signOut()}
			>
				<LogOut size={22} strokeWidth={2.4} aria-hidden="true" />
				{loggingOut ? t("settings.loggingOut") : t("settings.logout")}
			</button>
		</section>
	);
}
