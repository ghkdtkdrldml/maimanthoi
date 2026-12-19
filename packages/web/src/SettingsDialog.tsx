import { useEffect, useRef, useState } from "react";
import type { RoomSettings } from "shared";
import { SettingsFields, settingsValid } from "./SettingsFields.tsx";

/** 호스트용 게임 설정. 저장하면 다음 핸드부터 적용된다 */
export function SettingsDialog({
	current,
	onSave,
	onClose,
	onCloseRoom,
}: {
	current: RoomSettings;
	onSave: (s: RoomSettings) => void;
	onClose: () => void;
	onCloseRoom: () => void;
}) {
	const [value, setValue] = useState(current);
	const ref = useRef<HTMLDialogElement>(null);
	// 네이티브 모달: 포커스 가두기와 Esc 닫기를 브라우저가 처리한다
	useEffect(() => ref.current?.showModal(), []);

	return (
		<dialog
			ref={ref}
			onClose={onClose}
			className="m-auto w-[min(92vw,24rem)] rounded-2xl border border-brass/40 bg-felt-deep p-0 text-ink backdrop:bg-black/60 animate-banner"
		>
			<form
				className="flex flex-col gap-4 p-5"
				onSubmit={(e) => {
					e.preventDefault();
					if (!settingsValid(value)) return;
					onSave(value);
					ref.current?.close();
				}}
			>
				<h2 className="text-lg font-bold">게임 설정</h2>
				<SettingsFields value={value} onChange={setValue} />
				<p className="text-xs text-muted">
					진행 중인 핸드는 그대로 두고 다음 핸드부터 적용됩니다.
				</p>
				<div className="flex gap-2">
					<button
						type="button"
						onClick={() => ref.current?.close()}
						className="min-h-11 flex-1 rounded-lg border border-ink/30"
					>
						취소
					</button>
					<button
						type="submit"
						disabled={!settingsValid(value)}
						className="min-h-11 flex-1 rounded-lg bg-brass font-semibold text-felt-deep disabled:opacity-40"
					>
						저장
					</button>
				</div>
				<button
					type="button"
					onClick={() => {
						if (
							confirm(
								"방을 닫을까요? 진행 중인 핸드는 취소되고 모두 나가며 다시 들어올 수 없습니다. 원장·정산 기록은 남습니다.",
							)
						)
							onCloseRoom();
					}}
					className="min-h-11 rounded-lg border border-heart/60 text-heart"
				>
					방 닫기
				</button>
			</form>
		</dialog>
	);
}
