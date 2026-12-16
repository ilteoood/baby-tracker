import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { useI18n } from "../state/I18nProvider";

interface SheetProps {
	title: string;
	onClose: () => void;
	children: ReactNode;
	dismissible?: boolean;
	leading?: ReactNode;
}

export function Sheet({
	title,
	onClose,
	children,
	dismissible = true,
	leading,
}: SheetProps) {
	const { t } = useI18n();
	const dialogRef = useRef<HTMLDialogElement>(null);
	const titleId = useId();
	const latest = useRef({ dismissible, onClose });

	useEffect(() => {
		latest.current = { dismissible, onClose };
	});

	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) return;
		if (!dialog.open) dialog.showModal();
		const closeOnBackdropClick = (event: MouseEvent) => {
			if (latest.current.dismissible && event.target === dialog)
				latest.current.onClose();
		};
		dialog.addEventListener("click", closeOnBackdropClick);
		return () => {
			dialog.removeEventListener("click", closeOnBackdropClick);
			if (dialog.open) dialog.close();
		};
	}, []);

	return (
		<dialog
			ref={dialogRef}
			className="sheet"
			aria-labelledby={titleId}
			onCancel={(event) => {
				event.preventDefault();
				if (latest.current.dismissible) latest.current.onClose();
			}}
		>
			<div className="sheet-body">
				<header className="sheet-header">
					{leading}
					<h2 id={titleId}>{title}</h2>
					{dismissible && (
						<button
							type="button"
							className="icon-button"
							onClick={onClose}
							aria-label={t("common.close")}
						>
							<X size={22} strokeWidth={2.4} />
						</button>
					)}
				</header>
				{children}
			</div>
		</dialog>
	);
}
