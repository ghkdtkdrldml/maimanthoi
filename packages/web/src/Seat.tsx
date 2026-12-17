import type { HandPlayerView, SeatView } from "shared";
import { Card } from "./Card.tsx";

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

const R = 30;
const LEN = 2 * Math.PI * R;

export function Seat(p: Props) {
	const { seat, player, isMe, turnLeft, won } = p;
	const stack = player?.stack ?? seat.stack;
	const inHand = player && !player.folded;
	const winner = won !== undefined;
	const Root = p.onClick ? "button" : "div";
	return (
		<Root
			type={p.onClick ? "button" : undefined}
			onClick={p.onClick}
			title={p.onClick ? "이모티콘 던지기" : undefined}
			className={`flex flex-col items-center gap-1 transition-opacity duration-300 ${player?.folded || seat.sittingOut ? "opacity-40" : ""}`}
		>
			<div className="flex h-[52px] gap-0.5">
				{player &&
					!isMe &&
					// 폴드했어도 카드 보여주기로 공개하면 보인다
					(inHand || player.hole) &&
					(player.hole ?? [null, null]).map((c, i) => (
						<Card
							// 공개되면 key가 바뀌어 뒤집히는 연출이 나온다
							key={c ?? `back${i}`}
							card={c}
							size="sm"
							anim={c ? "flip" : "deal"}
							delayMs={i * 90}
						/>
					))}
			</div>
			{p.equity !== undefined && inHand && (
				<span
					key={p.equity}
					className={`rounded-full px-2 text-xs font-extrabold motion-safe:animate-pop ${p.equity >= 0.5 ? "bg-win text-felt-deep" : "bg-black/60 text-ink"}`}
				>
					{Math.round(p.equity * 100)}%
				</span>
			)}
			{p.madeHand && inHand && (
				<span
					className={`rounded px-1.5 text-[11px] font-semibold ${winner ? "bg-win text-felt-deep" : p.madeHand === "먹" ? "bg-black/30 text-muted line-through" : "bg-black/50 text-ink"}`}
				>
					{p.madeHand}
				</span>
			)}
			<div className="relative grid h-16 w-16 place-items-center">
				<svg
					className={`absolute inset-0 -rotate-90 rounded-full ${winner ? "motion-safe:animate-glow shadow-[0_0_0_3px_var(--color-win)]" : ""}`}
					viewBox="0 0 64 64"
					aria-hidden
				>
					<circle
						cx="32"
						cy="32"
						r={R}
						className={isMe ? "fill-rail" : "fill-felt-deep"}
						stroke="rgb(244 236 224 / 0.25)"
						strokeWidth="1"
					/>
					{turnLeft !== null && (
						<circle
							cx="32"
							cy="32"
							r={R}
							fill="none"
							strokeWidth="4"
							strokeLinecap="round"
							className={`transition-[stroke-dashoffset] duration-200 ease-linear ${turnLeft < 0.25 ? "stroke-heart" : "stroke-brass"}`}
							strokeDasharray={LEN}
							strokeDashoffset={LEN * (1 - turnLeft)}
						/>
					)}
				</svg>
				<span className="relative flex max-w-14 items-center gap-1 text-xs font-semibold">
					<span
						role="img"
						aria-label={seat.connected ? "온라인" : "오프라인"}
						className={`h-1.5 w-1.5 shrink-0 rounded-full ${seat.connected ? "bg-club" : "bg-muted"}`}
					/>
					<span className="truncate">{seat.nickname}</span>
				</span>
				<span
					title={`${p.number}번 자리`}
					className="absolute -left-1 -top-1 grid h-5 w-5 place-items-center rounded-md border border-ink/30 bg-felt-deep font-face text-[11px] font-bold text-ink/80"
				>
					{p.number}
				</span>
				{p.isButton && (
					<span
						title="딜러 버튼"
						className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full border border-felt-deep bg-ink text-[10px] font-bold text-felt-deep shadow"
					>
						D
					</span>
				)}
				{winner && (
					<span
						key={won}
						className="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-win px-2 py-0.5 text-sm font-extrabold text-felt-deep shadow-lg motion-safe:animate-rise"
					>
						+{won}
					</span>
				)}
			</div>
			<span
				className={`rounded-md px-2 py-0.5 text-sm font-bold shadow ${winner ? "bg-win text-felt-deep" : "bg-black/55 text-ink"}`}
			>
				{player?.allIn ? "올인" : stack.toLocaleString()}
			</span>
			{p.lastAction && !winner && (
				<span
					key={p.lastAction}
					className="text-[11px] font-semibold text-brass motion-safe:animate-pop"
				>
					{p.lastAction}
				</span>
			)}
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
			{player && player.bet > 0 && (
				<span
					key={player.bet}
					className="flex items-center gap-1 rounded-full bg-black/40 py-0.5 pl-0.5 pr-2 text-xs font-semibold motion-safe:animate-pop"
				>
					<span className="chip h-4 w-4 rounded-full" aria-hidden />
					{player.bet}
				</span>
			)}
		</Root>
	);
}
