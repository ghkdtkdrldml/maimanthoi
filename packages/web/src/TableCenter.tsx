import type { Card as CardCode } from "engine";
import type { HandView, RoomState, SeatView } from "shared";
import { Card } from "./Card.tsx";
import { signed } from "./result.ts";
import type { useStore } from "./store.ts";
import type { RoomActions } from "./useRoomSocket.ts";

type Store = ReturnType<typeof useStore.getState>;
interface Props {
	room: RoomState;
	hand: HandView | null;
	mySeat: SeatView | undefined;
	actions: RoomActions;
	winners: Store["winners"];
	boardResults: Store["boardResults"];
	madeHands: Store["madeHands"];
	bounty: Store["bounty"];
	/** 핸드 사이(런아웃 연출이 끝난 뒤) */
	between: boolean;
	stalled: boolean;
	canRebuy: boolean;
	/** 서버 시각 기준 지금 */
	now: number;
}

/** 번호가 붙은 보드(런잇트와이스)는 둘 다 들어가게 작은 카드로 */
function Board({ cards, label }: { cards: CardCode[]; label?: string }) {
	return (
		<div className="flex items-center gap-1">
			{label && (
				<span className="w-4 text-xs font-bold text-muted">{label}</span>
			)}
			{cards.map((c, i) => (
				// 플랍 세 장은 차례로 뒤집힌다
				<Card
					key={c}
					card={c}
					size={label ? "sm" : "board"}
					anim="flip"
					delayMs={i < 3 ? i * 140 : 0}
				/>
			))}
		</div>
	);
}

/** 테이블 가운데: 보드, 팟, 안내, 투표와 결과 배너 */
export function TableCenter(p: Props) {
	const { room, hand, mySeat, actions, winners, madeHands, bounty } = p;
	const me = hand?.players.find((x) => x.playerId === room.you);
	const nick = (id: string) =>
		room.seats.find((s) => s.playerId === id)?.nickname ?? "?";
	const winnerIds = Object.keys(winners);
	const approval = room.settings.rebuyMode === "approval";
	const rit = hand?.rit;
	const myVote = !!rit && rit.pending.includes(room.you);
	return (
		// 아래쪽은 내 좌석과 카드 자리(Table의 pos와 같은 값)라 비워 둔다
		<div className="absolute inset-x-0 top-0 bottom-[calc(8%+96px)] flex flex-col items-center justify-end gap-1 pb-1 sm:gap-2 sm:justify-center">
			<span
				className={`text-xs text-ink/70 ${hand?.board2 ? "max-sm:hidden" : ""}`}
			>
				블라인드 {room.settings.smallBlind}/{room.settings.bigBlind}
			</span>
			<Board cards={hand?.board ?? []} label={hand?.board2 ? "1" : undefined} />
			{hand?.board2 && <Board cards={hand.board2} label="2" />}
			{/* 결과 배너가 뜨면 팟은 이미 나눠졌다 */}
			{hand && hand.pot > 0 && winnerIds.length === 0 && (
				<span
					key={hand.pot}
					className="flex items-center gap-1.5 rounded-full bg-black/35 px-3 py-0.5 text-sm font-semibold animate-pop"
				>
					<span className="chip h-4 w-4 rounded-full" aria-hidden />팟{" "}
					{hand.pot.toLocaleString()}
				</span>
			)}
			{hand && hand.pots.length > 1 && winnerIds.length === 0 && (
				<div className="flex flex-wrap justify-center gap-1 text-xs font-semibold">
					{hand.pots.map((amount, i) => (
						<span
							// biome-ignore lint/suspicious/noArrayIndexKey: 팟 순서가 곧 메인·사이드 번호
							key={i}
							className="rounded-full bg-black/25 px-2 py-0.5"
						>
							{i === 0
								? "메인"
								: `사이드${hand.pots.length > 2 ? ` ${i}` : ""}`}{" "}
							{amount.toLocaleString()}
						</span>
					))}
				</div>
			)}
			{hand && rit && (
				<div
					role="status"
					className="flex flex-col items-center gap-1.5 rounded-xl border border-brass/60 bg-felt-deep/90 px-4 py-2 shadow-xl animate-banner"
				>
					<span className="text-sm font-semibold">
						런잇트와이스?{" "}
						{rit.deadline !== null &&
							`${Math.max(0, Math.ceil((rit.deadline - p.now) / 1000))}초`}
					</span>
					{myVote ? (
						<div className="flex gap-2">
							<button
								type="button"
								onClick={() => actions.ritVote(hand.handId, true)}
								className="min-h-11 rounded-lg bg-brass px-4 font-semibold text-felt-deep"
							>
								두 번
							</button>
							<button
								type="button"
								onClick={() => actions.ritVote(hand.handId, false)}
								className="min-h-11 rounded-lg border border-ink/40 px-4 font-semibold"
							>
								한 번
							</button>
						</div>
					) : (
						<span className="text-xs text-muted">
							{rit.pending.map(nick).join(", ")} 투표 기다리는 중
						</span>
					)}
				</div>
			)}
			{!room.started && (
				<span className="text-sm text-muted">
					{room.hostId === room.you
						? "자리에 앉은 뒤 게임 시작을 누르세요"
						: "호스트가 게임을 시작하길 기다리는 중"}
				</span>
			)}
			{room.started &&
				!room.settings.autoStartHands &&
				p.between &&
				!p.stalled &&
				room.pausedAt === null && (
					<span className="text-sm text-muted">
						{room.hostId === room.you
							? "위의 다음 핸드를 누르면 시작합니다"
							: "호스트가 다음 핸드를 시작하길 기다리는 중"}
					</span>
				)}
			{p.stalled && (
				<span className="max-w-60 text-center text-sm text-muted">
					칩이 있는 플레이어가 2명 이상이어야 다음 핸드를 시작합니다
				</span>
			)}
			{/* 보여주기 버튼은 휴대폰에서 내 좌석 왼쪽에 둔다. 넓은 화면에서는 배너 옆으로 놓아 보드가 위 좌석까지 밀리지 않게 한다 */}
			<div className="flex flex-col items-center gap-2 empty:hidden md:flex-row">
				{me && hand && p.between && !me.shown && (
					<button
						type="button"
						onClick={() => actions.show(hand.handId)}
						className="min-h-11 rounded-lg border border-brass px-4 font-semibold text-brass max-sm:absolute max-sm:top-[calc(100%+96px)] max-sm:left-[27%] max-sm:z-10 max-sm:w-17 max-sm:break-keep max-sm:-translate-1/2 max-sm:bg-felt-deep max-sm:px-1 max-sm:text-xs"
					>
						내 카드 보여주기
					</button>
				)}
				{p.canRebuy && mySeat && (
					<button
						type="button"
						onClick={() => actions.rebuy(mySeat.rebuyRequested)}
						className="min-h-11 rounded-lg bg-brass px-4 font-semibold text-felt-deep"
					>
						{mySeat.rebuyRequested
							? "리바이 요청 취소"
							: `리바이${approval ? " 요청" : ""} ${room.settings.buyIn.toLocaleString()}`}
					</button>
				)}
				{(winnerIds.length > 0 || bounty) && (
					<div
						role="status"
						className="flex flex-col items-center gap-0.5 rounded-xl border border-win/60 bg-felt-deep/90 px-4 py-2 text-center max-sm:max-w-54 max-sm:px-2 shadow-xl animate-banner"
					>
						{p.boardResults.map((wins, i) => (
							<span
								// biome-ignore lint/suspicious/noArrayIndexKey: 순서가 곧 보드 번호
								key={i}
								className="text-sm font-bold text-win sm:text-base"
							>
								<span className="mr-1.5 text-xs text-muted">보드 {i + 1}</span>
								{wins
									.map(
										(w) =>
											`${nick(w.playerId)} ${w.amount.toLocaleString()} 획득${w.hand ? ` (${w.hand})` : ""}`,
									)
									.join(", ")}
							</span>
						))}
						{/* 휴대폰에서는 좌석에 뜨는 ±금액으로 대신한다 */}
						{p.boardResults.length > 0 && (
							<span className="text-xs font-semibold text-ink max-sm:hidden">
								핸드 손익{" "}
								{winnerIds
									.map((id) => `${nick(id)} ${signed(winners[id] ?? 0)}`)
									.join(" · ")}
							</span>
						)}
						{(p.boardResults.length > 0 ? [] : winnerIds).map((id) => (
							<span
								key={id}
								className="text-sm font-bold text-win sm:text-base"
							>
								{nick(id)} {(winners[id] ?? 0) > 0 ? "승리" : "팟 일부 획득"}{" "}
								{signed(winners[id] ?? 0)}
								{madeHands[id] && (
									<span className="ml-1.5 text-xs font-semibold text-ink">
										{madeHands[id]}
									</span>
								)}
							</span>
						))}
						{bounty && (
							<span className="text-sm font-bold text-brass">
								7-2 바운티! {nick(bounty.playerId)} +
								{bounty.total.toLocaleString()}
							</span>
						)}
					</div>
				)}
			</div>
		</div>
	);
}
