import { X } from "lucide-react";
import { useI18n } from "../state/I18nProvider";
import { useToast } from "../state/ToastProvider";

export function Toaster() {
	const { t } = useI18n();
	const { toasts, dismiss } = useToast();

	return (
		<div className="toaster" role="status" aria-live="polite">
			{toasts.map((toast) => (
				<div key={toast.id} className="toast" data-tone={toast.tone ?? "info"}>
					<p className="toast-message">{toast.message}</p>
					<div className="toast-actions">
						{toast.actions?.map((action) => (
							<button
								key={action.label}
								type="button"
								className="toast-action"
								onClick={() => {
									dismiss(toast.id);
									action.onAction();
								}}
							>
								{action.label}
							</button>
						))}
						<button
							type="button"
							className="toast-dismiss"
							onClick={() => dismiss(toast.id)}
							aria-label={t("toast.dismiss")}
						>
							<X size={18} strokeWidth={2.4} />
						</button>
					</div>
				</div>
			))}
		</div>
	);
}
