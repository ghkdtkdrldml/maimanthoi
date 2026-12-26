import { useCallback, useEffect, useState } from "react";

import { ActionBar } from "./ActionBar.tsx";
import { CardSkinDialog } from "./CardSkinDialog.tsx";
import { ChatBubbles, ChatDock } from "./Chat.tsx";
import { ChipSweep, EmoteLayer, EmoteMenu } from "./EmoteLayer.tsx";
import { ERRORS, FATAL } from "./errors.ts";
import { NicknameForm } from "./NicknameForm.tsx";
import { PlayersDialog } from "./PlayersDialog.tsx";
import { CATEGORY } from "./present.ts";
import { RecordsDialog } from "./RecordsDialog.tsx";
import { Seat } from "./Seat.tsx";
import { SettingsDialog } from "./SettingsDialog.tsx";
import { SEATS, seatPos, usePhone } from "./seatPos.ts";
import { loadSession, useStore } from "./store.ts";
import { TableCenter } from "./TableCenter.tsx";
import { TableHeader } from "./TableHeader.tsx";
import { useRoomSocket } from "./useRoomSocket.ts";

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
	const phone = usePhone();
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
		boardResults,
		madeHands,
		chat,
		bubbles,
		bounty,
		emotes,
		sweep,
	} = useStore();
	const [locked, setLocked] = useState<string | null>(null);
	const [emoteTarget, setEmoteTarget] = useState<string | null>(null);
	const closeEmote = useCallback(() => setEmoteTarget(null), []);
	const hand = room?.hand ?? null;
	const now = useNow(!!hand?.deadline || !!hand?.rit) + clockOffset;

	useEffect(() => {
		// 닉네임이 겹치면 다시 고르게 한다(오류는 폼에 남겨 둔다)
		if (error === "NICKNAME_TAKEN" || error === "NICKNAME_LOCKED") {
			setLocked(error === "NICKNAME_LOCKED" ? nickname : null);
			return setNickname(null);
		}
		if (!error || FATAL.includes(error)) return;
		const t = setTimeout(() => useStore.setState({ error: null }), 4000);
		return () => clearTimeout(t);
	}, [error, nickname]);

	if (!nickname)
		return (
			<NicknameForm
				onSubmit={(n) => {
					useStore.setState({ error: null });
					setNickname(n);
				}}
				notice={error ? ERRORS[error] : undefined}
				locked={locked ?? undefined}
			/>
		);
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
	const full = room.seats.length >= room.settings.maxPlayers;
	const emoteSeat = room.seats.find((s) => s.playerId === emoteTarget);
	const pos = (seat: number) => {
		const [x, y] = seatPos((seat - base + SEATS) % SEATS, phone);
		// 이름표 중심 기준. 내 자리는 테이블 안에 들어가는 가장 아래
		return { left: `${x}%`, top: `${seat === mySeat?.seat ? 92 : y}%` };
	};

	return (
		<div className="mx-auto flex min-h-full max-w-5xl flex-col gap-3 p-3 pb-0">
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
			{playersOpen && room.hostId === room.you && (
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
					onCloseRoom={actions.closeRoom}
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

			{/* 넓은 화면은 헤더와 레이즈 영역까지 한 화면에 들어오게 높이에 맞춰 줄인다 */}
			<div className="relative mx-auto aspect-[5/7] w-full max-w-md rounded-[56px] border-[14px] border-rail bg-felt shadow-[inset_0_0_60px_rgb(0_0_0/0.5)] sm:aspect-[16/9] sm:max-w-[max(40rem,calc((100dvh-12rem)*16/9))] sm:rounded-[110px]">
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
					boardResults={boardResults}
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
					const isMe = !!seat && seat.playerId === room.you;
					return (
						<div
							// biome-ignore lint/suspicious/noArrayIndexKey: 좌석 번호가 곧 위치
							key={i}
							// 카드+간격+이름표 절반만큼 올려 이름표 중심을 고정한다(나 72+4+20, 휴대폰의 남 52+4+20)
							className={`absolute -translate-x-1/2 ${isMe ? "-translate-y-24" : seat ? "-translate-y-19 sm:-translate-y-1/2" : "-translate-y-1/2"}`}
							style={pos(i)}
							data-emote-seat={(seat && !isMe) || undefined}
						>
							{seat ? (
								<Seat
									seat={seat}
									player={player}
									isButton={hand?.buttonSeat === i}
									isMe={isMe}
									turnLeft={
										toAct && hand?.deadline
											? Math.max(0, Math.min(1, (hand.deadline - now) / turnMs))
											: null
									}
									lastAction={lastActions[seat.playerId]}
									won={winners[seat.playerId]}
									madeHand={
										madeHands[seat.playerId] ??
										(isMe && hand?.made ? CATEGORY[hand.made] : undefined)
									}
									equity={stageEquity?.win[seat.playerId]}
									number={i + 1}
									onClick={
										room.settings.emotesEnabled && !isMe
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
									disabled={!!mySeat || full}
									onClick={() => actions.sit(i)}
									aria-label={`${i + 1}번 자리에 앉기`}
									className="flex h-16 w-14 flex-col items-center justify-center rounded-xl border-2 border-ink/20 text-muted enabled:hover:border-brass enabled:hover:text-brass disabled:cursor-default"
								>
									<span className="font-face text-xl font-bold">{i + 1}</span>
									{!mySeat && (
										<span className="text-[11px]">
											{full ? "만석" : "앉기"}
										</span>
									)}
								</button>
							)}
						</div>
					);
				})}
				<ChipSweep sweep={sweep} pos={pos} />
				<EmoteLayer room={room} emotes={emotes} pos={pos} />
				<ChatBubbles room={room} bubbles={bubbles} pos={pos} />
				{emoteSeat && room.settings.emotesEnabled && (
					<EmoteMenu
						key={emoteSeat.playerId}
						pos={pos(emoteSeat.seat)}
						onPick={(id) => {
							actions.emote(emoteSeat.playerId, id);
							setEmoteTarget(null);
						}}
						onClose={closeEmote}
					/>
				)}
			</div>

			{/* 내 차례가 아니어도 버튼 한 줄 높이를 비워 채팅 버튼이 움직이지 않게 한다 */}
			<div className="sticky bottom-0 z-40 mt-auto bg-room/95 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
				<ChatDock
					room={room}
					chat={chat}
					bubbles={bubbles}
					send={actions.chat}
				/>
				<div className="mx-auto min-h-11 max-w-2xl">
					{hand?.legal && room.pausedAt === null && (
						<ActionBar
							key={`${hand.handId}-${hand.street}`}
							hand={hand}
							legal={hand.legal}
							step={room.settings.bigBlind}
							act={actions.act}
						/>
					)}
				</div>
			</div>
		</div>
	);
}
