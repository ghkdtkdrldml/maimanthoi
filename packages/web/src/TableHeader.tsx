import type { ReactNode } from "react";
import type { RoomState, SeatView } from "shared";
import type { RoomActions } from "./useRoomSocket.ts";

const btn = "min-h-11 rounded-lg border border-ink/30 px-3";

/** 테이블 위 줄: 햄버거 메뉴, 시작, 정지(호스트), 자리비움 */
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
	const badge = rebuys > 0 && (
		<span className="grid h-5 min-w-5 place-items-center rounded-full bg-brass px-1 text-[11px] font-bold text-felt-deep">
			{rebuys}
		</span>
	);
	const items: { label: string; onClick: () => void; badge?: ReactNode }[] = [
		...(isHost
			? [
					{ label: "플레이어 관리", onClick: openPlayers, badge },
					{ label: "게임 설정", onClick: openSettings },
				]
			: []),
		{ label: "기록", onClick: openRecords },
		{ label: "꾸미기", onClick: openCardSkin },
		{
			label: "초대 링크 복사",
			onClick: () => navigator.clipboard.writeText(location.href),
		},
		...(mySeat
			? [
					{
						label: mySeat.leaving ? "핸드 끝나면 일어남" : "일어나기",
						onClick: actions.stand,
					},
				]
			: []),
	];
	return (
		<header className="flex items-center gap-2 text-sm">
			<button
				type="button"
				popoverTarget="table-menu"
				aria-label={`메뉴${isHost && rebuys ? `, 리바이 요청 ${rebuys}건` : ""}`}
				title="메뉴"
				className="relative mr-auto grid min-h-11 min-w-11 place-items-center rounded-lg border border-ink/30"
			>
				<svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden>
					<path d="M3 5h18v2H3zM3 11h18v2H3zM3 17h18v2H3z" />
				</svg>
				{isHost && (
					<span className="absolute -right-1.5 -top-1.5">{badge}</span>
				)}
			</button>
			{/* popover라 바깥을 누르거나 Esc로 닫힌다. 왼쪽 위치는 max-w-5xl 본문에 맞춘다 */}
			<div
				id="table-menu"
				popover="auto"
				className="absolute inset-auto left-[max(0.75rem,calc(50vw-31.25rem))] top-16 m-0 min-w-48 flex-col rounded-xl border border-ink/20 bg-felt-deep p-1 text-sm text-ink shadow-xl open:flex"
			>
				{items.map((m) => (
					<button
						key={m.label}
						type="button"
						popoverTarget="table-menu"
						popoverTargetAction="hide"
						onClick={m.onClick}
						className="flex min-h-11 items-center justify-between gap-3 rounded-lg px-3 text-left hover:bg-black/30"
					>
						{m.label}
						{m.badge}
					</button>
				))}
			</div>
			{isHost && canStart && (
				<button
					type="button"
					onClick={actions.start}
					className="min-h-11 rounded-lg bg-brass px-4 font-semibold text-felt-deep"
				>
					{room.started ? "다음 핸드" : "게임 시작"}
				</button>
			)}
			{isHost && <PauseButtons room={room} actions={actions} />}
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
		</header>
	);
}

function PauseButtons({
	room,
	actions,
}: {
	room: RoomState;
	actions: RoomActions;
}) {
	if (room.pausedAt !== null || room.pauseAfterHand)
		return (
			<button type="button" onClick={actions.resume} className={btn}>
				{room.pausedAt !== null ? "재개" : "예약 취소"}
			</button>
		);
	return (
		[
			["now", "즉시 정지", "M6 4h4v16H6zM14 4h4v16h-4z"],
			["afterHand", "핸드 끝나고 정지", "M5 5h14v14H5z"],
		] as const
	).map(([mode, label, path]) => (
		<button
			key={mode}
			type="button"
			onClick={() => actions.pause(mode)}
			aria-label={label}
			title={label}
			className="grid min-h-11 min-w-11 place-items-center rounded-lg border border-ink/30"
		>
			<svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden>
				<path d={path} />
			</svg>
		</button>
	));
}
