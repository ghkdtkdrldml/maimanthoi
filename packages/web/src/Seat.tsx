import type { HandPlayerView, SeatView } from "shared";
import { Card } from "./Card.tsx";
import { signed } from "./result.ts";

interface Props {
	seat: SeatView;
	player: HandPlayerView | undefined;
	isButton: boolean;
	isMe: boolean;
	/** 차례 남은 비율 0..1. 차례가 아니면 null */
	turnLeft: number | null;
	lastAction: string | undefined;
	/** 지난 핸드 순이익. 이긴 사람만 */
	won: number | undefined;
	madeHand: string | undefined;
	/** 올인 런아웃 중 이 단계의 승률(0..1) */
	equity: number | undefined;
	/** 좌석 번호(1부터) */
	number: number;
	/** 있으면 좌석을 눌러 이모티콘 메뉴를 연다 */
	onClick?: () => void;
}

/** 내 좌석은 자리를 아끼려고 이름표 양옆에 액션·베팅을 붙인다 */
const SIDE = "absolute top-1/2 -translate-y-1/2 whitespace-nowrap";

export function Seat(p: Props) {
	const { seat, player, isMe, turnLeft, won } = p;
	const stack = player?.stack ?? seat.stack;
	const inHand = player && !player.folded;
	const winner = won !== undefined;
	const Root = p.onClick ? "button" : "div";
	const equity = p.equity !== undefined && inHand && (
		<span
			key={p.equity}
			className={`rounded-full px-2 text-xs font-extrabold animate-pop ${p.equity >= 0.5 ? "bg-win text-felt-deep" : "bg-black/60 text-ink"}`}
		>
			{Math.round(p.equity * 100)}%
		</span>
	);
	const made = p.madeHand && inHand && (
		<span
			className={`whitespace-nowrap rounded px-1.5 text-[11px] font-semibold ${winner ? "bg-win text-felt-deep" : p.madeHand === "먹" ? "bg-black/80 text-muted line-through" : isMe ? "bg-black/80 text-brass" : "bg-black/80 text-ink"}`}
		>
			{p.madeHand}
		</span>
	);
	const action = p.lastAction && !winner && (
		<span
			key={p.lastAction}
			className={`text-[11px] font-semibold text-brass animate-pop ${isMe ? `${SIDE} right-full mr-1` : ""}`}
		>
			{p.lastAction}
		</span>
	);
	// 남의 액션 문구에 이미 금액이 있으면 칩을 생략해 아래 좌석을 가리지 않는다
	const bet = player &&
		player.bet > 0 &&
		(isMe || !/\d/.test(p.lastAction ?? "")) && (
			<span
				key={player.bet}
				className={`flex items-center gap-1 rounded-full bg-black/40 py-0.5 pl-0.5 pr-2 text-xs font-semibold animate-pop ${isMe ? `${SIDE} left-full ml-1` : ""}`}
			>
				<span className="chip h-4 w-4 rounded-full" aria-hidden />
				{player.bet}
			</span>
		);
	return (
		<Root
			type={p.onClick ? "button" : undefined}
			onClick={p.onClick}
			title={p.onClick ? "이모티콘 던지기" : undefined}
			className={`flex flex-col items-center gap-1 transition-opacity duration-300 ${player?.folded || seat.sittingOut ? "opacity-40" : ""}`}
		>
			<div
				className={`relative flex gap-0.5 ${isMe ? "h-[72px]" : "h-[52px]"}`}
			>
				{player &&
					// 폴드했어도 카드 보여주기로 공개하면 보인다
					(inHand || player.hole) &&
					(player.hole ?? [null, null]).map((c, i) => (
						<Card
							// 공개되면 key가 바뀌어 뒤집히는 연출이 나온다
							key={c ?? `back${i}`}
							card={c}
							size={isMe ? "md" : "sm"}
							anim={c && !isMe ? "flip" : "deal"}
							delayMs={i * 90}
						/>
					))}
				{/* 승률·족보는 카드 아래쪽에 겹친다(숫자는 왼쪽 위라 가리지 않는다) */}
				<div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-0.5">
					{equity}
					{made}
				</div>
			</div>
			<div
				className={`relative flex h-10 w-19 flex-col items-center justify-center rounded-lg border px-1 leading-tight shadow ${isMe ? "bg-rail" : "bg-felt-deep"} ${turnLeft !== null ? "border-brass" : "border-ink/25"} ${winner ? "animate-glow shadow-[0_0_0_3px_var(--color-win)]" : ""}`}
			>
				{turnLeft !== null && (
					<div
						aria-hidden
						className="absolute inset-0 flex items-end overflow-hidden rounded-lg"
					>
						<div
							className={`h-1 transition-[width] duration-200 ease-linear ${turnLeft < 0.25 ? "bg-heart" : "bg-brass"}`}
							style={{ width: `${turnLeft * 100}%` }}
						/>
					</div>
				)}
				<span className="flex max-w-full items-center gap-1 text-xs font-semibold">
					<span
						role="img"
						aria-label={seat.connected ? "온라인" : "오프라인"}
						className={`h-1.5 w-1.5 shrink-0 rounded-full ${seat.connected ? "bg-club" : "bg-muted"}`}
					/>
					<span className="truncate">{seat.nickname}</span>
				</span>
				<span className={`text-sm font-bold ${winner ? "text-win" : ""}`}>
					{player?.allIn ? "올인" : stack.toLocaleString()}
				</span>
				<span
					title={`${p.number}번 자리`}
					className="absolute -left-2 -top-2 grid h-5 w-5 place-items-center rounded-md border border-ink/30 bg-felt-deep font-face text-[11px] font-bold text-ink/80"
				>
					{p.number}
				</span>
				{p.isButton && (
					<span
						title="딜러 버튼"
						className="absolute -right-2 -top-2 grid h-5 w-5 place-items-center rounded-full border border-felt-deep bg-ink text-[10px] font-bold text-felt-deep shadow"
					>
						D
					</span>
				)}
				{winner && (
					<span
						key={won}
						className={`${isMe ? `${SIDE} left-full ml-1` : "absolute top-[calc(100%+4px)] left-1/2 -translate-x-1/2 whitespace-nowrap"} rounded-full bg-win px-2 py-0.5 text-sm font-extrabold text-felt-deep shadow-lg animate-rise`}
					>
						{signed(won)}
					</span>
				)}
				{isMe && action}
				{isMe && !winner && bet}
			</div>
			{!isMe && action}
			{seat.sittingOut && (
				<span className="text-[10px] text-muted">자리비움</span>
			)}
			{seat.rebuyRequested && (
				<span className="text-[10px] text-brass">리바이 승인 대기</span>
			)}
			{seat.offlineSince !== null && (
				<span className="text-[10px] text-muted">
					오프라인 {Math.floor((Date.now() - seat.offlineSince) / 60_000)}분
					{turnLeft !== null && ", 자동 처리 예정"}
				</span>
			)}
			{!isMe && bet}
		</Root>
	);
}
