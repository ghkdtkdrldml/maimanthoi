import type { RoomState, SeatView } from "shared";
import type { RoomActions } from "./useRoomSocket.ts";

const btn = "min-h-11 rounded-lg border border-ink/30 px-3";

/** 테이블 위 줄: 홈, 블라인드, 설정, 초대, 시작, 내 좌석 버튼 */
export function TableHeader({
	room,
	mySeat,
	actions,
	openSettings,
	openPlayers,
	openRecords,
	openCardSkin,
}: {
	room: RoomState;
	mySeat: SeatView | undefined;
	actions: RoomActions;
	openSettings: () => void;
	openPlayers: () => void;
	openRecords: () => void;
	openCardSkin: () => void;
}) {
	const isHost = room.hostId === room.you;
	const rebuys = room.seats.filter((s) => s.rebuyRequested).length;
	// 자동 시작을 끄면 핸드 사이마다 호스트가 연다
	const idle = !room.hand || room.hand.street === "complete";
	const canStart =
		!room.started || (!room.settings.autoStartHands && idle && !room.pausedAt);
	return (
		<header className="flex flex-wrap items-center gap-3 text-sm">
			<a href="/" className="font-bold text-brass">
				홈
			</a>
			<span className="text-muted">
				블라인드 {room.settings.smallBlind}/{room.settings.bigBlind}
			</span>
			{isHost && (
				<button
					type="button"
					onClick={openPlayers}
					aria-label={`플레이어 관리${rebuys ? `, 리바이 요청 ${rebuys}건` : ""}`}
					title="플레이어 관리"
					className="relative ml-auto grid min-h-11 min-w-11 place-items-center rounded-lg border border-ink/30"
				>
					<svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden>
						<circle cx="12" cy="8" r="4" />
						<path d="M4 21a8 8 0 0 1 16 0z" />
					</svg>
					{rebuys > 0 && (
						<span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-brass px-1 text-[11px] font-bold text-felt-deep">
							{rebuys}
						</span>
					)}
				</button>
			)}
			{isHost && (
				<button
					type="button"
					onClick={openSettings}
					aria-label="게임 설정"
					title="게임 설정"
					className="grid min-h-11 min-w-11 place-items-center rounded-lg border border-ink/30 text-xl"
				>
					⚙
				</button>
			)}
			<button
				type="button"
				onClick={openRecords}
				className={`${btn} ${isHost ? "" : "ml-auto"}`}
			>
				기록
			</button>
			<button type="button" onClick={openCardSkin} className={btn}>
				꾸미기
			</button>
			<button
				type="button"
				onClick={() => navigator.clipboard.writeText(location.href)}
				className={btn}
			>
				초대 링크 복사
			</button>
			{isHost && canStart && (
				<button
					type="button"
					onClick={actions.start}
					className="min-h-11 rounded-lg bg-brass px-4 font-semibold text-felt-deep"
				>
					{room.started ? "다음 핸드" : "게임 시작"}
				</button>
			)}
			{mySeat && (
				<button
					type="button"
					onClick={() => actions.sitOut(!mySeat.sittingOut)}
					aria-pressed={mySeat.sittingOut}
					className={mySeat.sittingOut ? `${btn} border-brass text-brass` : btn}
				>
					{mySeat.sittingOut ? "복귀" : "자리비움"}
				</button>
			)}
			{mySeat && (
				<button type="button" onClick={actions.stand} className={btn}>
					{mySeat.leaving ? "핸드 끝나면 일어남" : "일어나기"}
				</button>
			)}
		</header>
	);
}
