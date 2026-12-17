import { useEffect, useState } from "react";

import { ActionBar } from "./ActionBar.tsx";
import { Card } from "./Card.tsx";
import { CardSkinDialog } from "./CardSkinDialog.tsx";
import { EmoteLayer } from "./EmoteLayer.tsx";
import { EMOTE_ICON } from "./emotes.ts";
import { NicknameForm } from "./NicknameForm.tsx";
import { PlayersDialog } from "./PlayersDialog.tsx";
import { CATEGORY } from "./present.ts";
import { RecordsDialog } from "./RecordsDialog.tsx";
import { Seat } from "./Seat.tsx";
import { SettingsDialog } from "./SettingsDialog.tsx";
import { SidePanel } from "./SidePanel.tsx";
import { loadSession, useStore } from "./store.ts";
import { TableCenter } from "./TableCenter.tsx";
import { TableHeader } from "./TableHeader.tsx";
import { useRoomSocket } from "./useRoomSocket.ts";

const SEATS = 9;

const ERRORS: Record<string, string> = {
	ROOM_NOT_FOUND: "방이 없습니다. 주소를 확인하거나 홈에서 새로 만드세요.",
	SEAT_TAKEN: "이미 누가 앉은 자리입니다.",
	NOT_HOST: "호스트만 할 수 있습니다.",
	NOT_YOUR_TURN: "내 차례가 아닙니다.",
	PAUSED: "일시정지 중입니다.",
	KICKED: "호스트가 방에서 내보냈습니다.",
	REPLACED: "다른 창에서 이 방에 들어와 여기 연결을 끊었습니다.",
	REBUY_DENIED: "호스트가 리바이를 거절했습니다.",
	NOT_BUSTED: "칩이 0이고 진행 중인 핸드가 없을 때만 리바이할 수 있습니다.",
	RATE_LIMITED: "너무 빠릅니다. 잠시 뒤 다시 보내세요.",
	CHAT_DISABLED: "호스트가 채팅을 껐습니다.",
	EMOTES_DISABLED: "호스트가 이모티콘을 껐습니다.",
};
/** 서버가 연결을 끊은 경우. 다시 연결하지 않으니 메시지를 계속 보여준다 */
const FATAL = ["KICKED", "REPLACED"];

/** 200ms마다 다시 그려 타이머 링을 움직인다 */
function useNow(active: boolean): number {
	const [now, setNow] = useState(Date.now());
	useEffect(() => {
		if (!active) return;
		const t = setInterval(() => setNow(Date.now()), 200);
		return () => clearInterval(t);
	}, [active]);
	return now;
}

export function Table({ roomId }: { roomId: string }) {
	const [nickname, setNickname] = useState<string | null>(
		loadSession().nickname ?? null,
	);
	const actions = useRoomSocket(roomId, nickname);
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [playersOpen, setPlayersOpen] = useState(false);
	const [recordsOpen, setRecordsOpen] = useState(false);
	const [skinOpen, setSkinOpen] = useState(false);
	const {
		room,
		connected,
		clockOffset,
		error,
		lastActions,
		winners,
		madeHands,
		chat,
		bounty,
		emotes,
	} = useStore();
	const [emoteTarget, setEmoteTarget] = useState<string | null>(null);
	const hand = room?.hand ?? null;
	const now = useNow(!!hand?.deadline || !!hand?.rit) + clockOffset;

	useEffect(() => {
		if (!error || FATAL.includes(error)) return;
		const t = setTimeout(() => useStore.setState({ error: null }), 4000);
		return () => clearTimeout(t);
	}, [error]);

	if (!nickname) return <NicknameForm onSubmit={setNickname} />;
	if (!room)
		return (
			<p className="p-6 text-muted">
				{error ? (ERRORS[error] ?? error) : "입장하는 중"}
			</p>
		);

	const mySeat = room.seats.find((s) => s.playerId === room.you);
	const me = hand?.players.find((p) => p.playerId === room.you);
	const turnMs = room.settings.turnSeconds * 1000;
	// 내 자리를 아래 가운데로 돌려서 배치
	const base = mySeat?.seat ?? 0;
	const winnerIds = Object.keys(winners);
	// 지금 보이는 보드 장수에 맞는 런아웃 단계의 승률. 첫 보드가 다 깔리면 둘째 보드
	const run2 = !!hand?.board2 && hand.board.length === 5;
	const stageEquity = hand?.equity?.find((e) =>
		run2
			? e.run === 2 && e.board === hand?.board2?.length
			: e.run === 1 && e.board === hand?.board.length,
	);
	// 핸드 사이(런아웃 연출이 끝난 뒤)에만 판단한다. 연출 중엔 seats 스택이 이미 최종값이라 결과가 새어 보인다
	const between = !hand || (hand.street === "complete" && winnerIds.length > 0);
	const funded = room.seats.filter(
		(s) => s.stack > 0 && !s.leaving && !s.sittingOut,
	).length;
	const stalled =
		room.started && between && funded < 2 && room.pausedAt === null;
	// 남이 진행 중인 핸드에 내가 없으면 바로 리바이할 수 있다
	const canRebuy = !!mySeat && mySeat.stack === 0 && (between || !me);
	const pos = (seat: number) => {
		const a = Math.PI / 2 + ((seat - base) * 2 * Math.PI) / SEATS;
		// 초타원(n=4): 원 대신 둥근 직사각형 둘레를 따라 놓는다
		const sq = (v: number) => Math.sign(v) * Math.sqrt(Math.abs(v));
		return {
			left: `${50 + 45 * sq(Math.cos(a))}%`,
			top: `${50 + 43 * sq(Math.sin(a))}%`,
		};
	};

	return (
		<div className="mx-auto flex h-full max-w-5xl flex-col gap-3 p-3">
			<TableHeader
				room={room}
				mySeat={mySeat}
				actions={actions}
				openSettings={() => setSettingsOpen(true)}
				openPlayers={() => setPlayersOpen(true)}
				openRecords={() => setRecordsOpen(true)}
				openCardSkin={() => setSkinOpen(true)}
			/>
			{skinOpen && <CardSkinDialog onClose={() => setSkinOpen(false)} />}
			{recordsOpen && (
				<RecordsDialog room={room} onClose={() => setRecordsOpen(false)} />
			)}
			{playersOpen && (
				<PlayersDialog
					room={room}
					actions={actions}
					onClose={() => setPlayersOpen(false)}
				/>
			)}
			{settingsOpen && (
				<SettingsDialog
					current={room.settings}
					onSave={actions.updateSettings}
					onClose={() => setSettingsOpen(false)}
				/>
			)}

			{(room.pausedAt !== null || room.pauseAfterHand) && (
				<p
					role="status"
					className="rounded bg-brass/90 px-3 py-2 text-sm font-semibold text-felt-deep"
				>
					{room.pausedAt !== null
						? `호스트가 게임을 일시정지했습니다 (${new Date(room.pausedAt - clockOffset).toLocaleTimeString()})`
						: "이번 핸드가 끝나면 일시정지합니다"}
				</p>
			)}
			{!room.hostOnline && (
				<p className="rounded bg-black/50 px-3 py-2 text-sm text-muted">
					호스트가 오프라인입니다
				</p>
			)}
			{!connected && !FATAL.includes(error ?? "") && (
				<p className="rounded bg-heart/80 px-3 py-2 text-sm">
					연결이 끊겼습니다. 다시 연결하는 중
				</p>
			)}
			{error && (
				<p role="alert" className="rounded bg-black/60 px-3 py-2 text-sm">
					{ERRORS[error] ?? error}
				</p>
			)}

			<div className="flex flex-col gap-3 lg:flex-row lg:items-start">
				<div className="relative mx-auto aspect-[3/4] w-full max-w-md rounded-[56px] border-[14px] border-rail bg-felt shadow-[inset_0_0_60px_rgb(0_0_0/0.5)] sm:aspect-[16/9] sm:max-w-none sm:rounded-[110px] lg:flex-1">
					{/* 펠트에 인쇄된 베팅 라인 */}
					<div
						aria-hidden
						className="pointer-events-none absolute inset-[16%] rounded-[32px] border-2 border-ink/15 sm:inset-x-[14%] sm:inset-y-[20%] sm:rounded-[80px]"
					/>
					<TableCenter
						room={room}
						hand={hand}
						mySeat={mySeat}
						actions={actions}
						winners={winners}
						madeHands={madeHands}
						bounty={bounty}
						between={between}
						stalled={stalled}
						canRebuy={canRebuy}
						now={now}
					/>
					{Array.from({ length: SEATS }, (_, i) => {
						const seat = room.seats.find((s) => s.seat === i);
						const player = hand?.players.find((p) => p.seat === i);
						const toAct = !!seat && hand?.toAct === seat.playerId;
						return (
							<div
								// biome-ignore lint/suspicious/noArrayIndexKey: 좌석 번호가 곧 위치
								key={i}
								className="absolute -translate-x-1/2 -translate-y-1/2"
								style={pos(i)}
							>
								{seat && emoteTarget === seat.playerId && (
									<div className="absolute bottom-full left-1/2 z-20 mb-1 flex -translate-x-1/2 gap-1 rounded-xl bg-felt-deep p-1 shadow-xl">
										{Object.entries(EMOTE_ICON).map(([id, e]) => (
											<button
												key={id}
												type="button"
												aria-label={e.label}
												onClick={() => {
													actions.emote(
														seat.playerId,
														id as keyof typeof EMOTE_ICON,
													);
													setEmoteTarget(null);
												}}
												className="grid h-11 w-11 place-items-center rounded-lg text-2xl hover:bg-black/30"
											>
												{e.icon}
											</button>
										))}
									</div>
								)}
								{seat ? (
									<Seat
										seat={seat}
										player={player}
										isButton={hand?.buttonSeat === i}
										isMe={seat.playerId === room.you}
										turnLeft={
											toAct && hand?.deadline
												? Math.max(
														0,
														Math.min(1, (hand.deadline - now) / turnMs),
													)
												: null
										}
										lastAction={lastActions[seat.playerId]}
										won={winners[seat.playerId]}
										madeHand={madeHands[seat.playerId]}
										equity={stageEquity?.win[seat.playerId]}
										number={i + 1}
										onClick={
											room.settings.emotesEnabled && seat.playerId !== room.you
												? () =>
														setEmoteTarget((t) =>
															t === seat.playerId ? null : seat.playerId,
														)
												: undefined
										}
									/>
								) : (
									// 빈 자리: 펠트에 그려진 번호 칸
									<button
										type="button"
										disabled={!!mySeat}
										onClick={() => actions.sit(i)}
										aria-label={`${i + 1}번 자리에 앉기`}
										className="flex h-16 w-14 flex-col items-center justify-center rounded-xl border-2 border-ink/20 text-muted enabled:hover:border-brass enabled:hover:text-brass disabled:cursor-default"
									>
										<span className="font-face text-xl font-bold">{i + 1}</span>
										{!mySeat && <span className="text-[11px]">앉기</span>}
									</button>
								)}
							</div>
						);
					})}
					<EmoteLayer room={room} emotes={emotes} pos={pos} />
				</div>
				<SidePanel room={room} chat={chat} actions={actions} />
			</div>

			{me && hand && room.pausedAt === null && (
				<div className="sticky bottom-0 flex flex-col gap-3 bg-room/95 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:flex-row sm:items-end">
					<div className="flex justify-center gap-1">
						{(me.hole ?? []).map((c, i) => (
							<Card key={c} card={c} size="lg" anim="deal" delayMs={i * 120} />
						))}
						{hand.made && !me.folded && (
							<span className="self-center rounded-md bg-black/50 px-2 py-1 text-sm font-bold text-brass">
								{CATEGORY[hand.made]}
							</span>
						)}
					</div>
					<div className="flex-1">
						<ActionBar hand={hand} act={actions.act} />
					</div>
				</div>
			)}
		</div>
	);
}
