import { useState } from "react";
import type { HandView, PlayerActionPayload } from "shared";

const btn =
	"min-h-11 rounded-lg px-1 font-semibold disabled:border-2 disabled:bg-transparent disabled:text-ink/60 disabled:cursor-not-allowed";
const small =
	"min-h-11 rounded-lg border border-brass/50 text-xs text-brass sm:text-sm";
const PERCENTS = [20, 30, 50, 100];

/** 팟의 percent%만큼 올린 총액. 콜한 뒤의 팟 기준이고 레이즈 가능 범위로 자른다 */
export function potRaiseTo(
	percent: number,
	p: { pot: number; bet: number; call: number; min: number; max: number },
): number {
	const to = p.bet + p.call + Math.round(((p.pot + p.call) * percent) / 100);
	return Math.max(p.min, Math.min(p.max, to));
}

/** legal은 서버가 준 값. 화면은 버튼을 켜고 끌 뿐이고 서버가 다시 검증한다. 스트리트마다 key로 새로 만든다 */
export function ActionBar({
	hand,
	legal,
	step,
	act,
}: {
	hand: HandView;
	legal: NonNullable<HandView["legal"]>;
	/** -/+ 버튼 한 번에 바뀌는 칩(BB) */
	step: number;
	act: (p: PlayerActionPayload) => void;
}) {
	const { minRaiseTo: min, maxRaiseTo: max, callAmount: call } = legal;
	const [amount, setAmount] = useState(min);
	const [raising, setRaising] = useState(false);
	const can = (a: (typeof legal.actions)[number]) => legal.actions.includes(a);
	const canRaise = can("bet") || can("raise");
	const raiseLabel = can("bet") ? "벳" : "레이즈";
	const clamp = (v: number) => Math.max(min, Math.min(max, Math.round(v)));
	const to = clamp(amount);

	const send = (p: { type: PlayerActionPayload["type"]; amount?: number }) => {
		setRaising(false);
		act({ ...p, handId: hand.handId } as PlayerActionPayload);
	};

	if (raising && canRaise) {
		const bet = hand.players.find((p) => p.playerId === hand.toAct)?.bet ?? 0;
		const size = { pot: hand.pot, bet, call, min, max };
		return (
			<div className="flex gap-2">
				<div className="flex min-w-0 flex-1 flex-col gap-2">
					<div className="flex items-center gap-1">
						<input
							type="number"
							aria-label="레이즈 금액 직접 입력"
							min={min}
							max={max}
							value={amount}
							onChange={(e) => setAmount(Number(e.target.value))}
							className="min-h-11 w-15 rounded bg-black/40 px-1 text-right sm:w-24"
						/>
						<input
							type="range"
							aria-label="레이즈 금액"
							min={min}
							max={max}
							value={to}
							onChange={(e) => setAmount(Number(e.target.value))}
							className="h-11 min-w-0 flex-1 accent-brass"
						/>
						<button
							type="button"
							aria-label="금액 줄이기"
							onClick={() => setAmount(clamp(to - step))}
							className={`${small} w-9 shrink-0 text-lg sm:w-11`}
						>
							−
						</button>
						<button
							type="button"
							aria-label="금액 늘리기"
							onClick={() => setAmount(clamp(to + step))}
							className={`${small} w-9 shrink-0 text-lg sm:w-11`}
						>
							+
						</button>
					</div>
					<div className="flex gap-1">
						{PERCENTS.map((n) => (
							<button
								key={n}
								type="button"
								aria-label={`팟의 ${n}%`}
								onClick={() => setAmount(potRaiseTo(n, size))}
								className={`${small} flex-1`}
							>
								{n}%
							</button>
						))}
						<button
							type="button"
							onClick={() => setAmount(max)}
							className={`${small} flex-1`}
						>
							올인
						</button>
					</div>
				</div>
				<button
					type="button"
					onClick={() => setRaising(false)}
					className={`${btn} w-12 shrink-0 border border-ink/30 text-sm sm:w-20`}
				>
					뒤로
				</button>
				<button
					type="button"
					onClick={() =>
						send(
							to >= max
								? { type: "allIn" }
								: { type: can("bet") ? "bet" : "raise", amount: to },
						)
					}
					className={`${btn} w-18 shrink-0 bg-brass text-felt-deep sm:w-28`}
				>
					<span className="block">{to >= max ? "올인" : raiseLabel}</span>
					{to.toLocaleString()}
				</button>
			</div>
		);
	}

	// 콜 금액이 스택 이상이면 서버는 call 대신 allIn만 허용한다
	const shortCall = call > 0 && !can("call") && can("allIn");
	// 정식 레이즈에는 모자라지만 콜보다 많은 스택은 바로 올인만 된다
	const shoveOnly = !canRaise && !shortCall && can("allIn");
	return (
		<div className="grid grid-cols-4 gap-2">
			<button
				type="button"
				disabled={!can("call") && !shortCall}
				onClick={() => send({ type: shortCall ? "allIn" : "call" })}
				className={`${btn} border-club bg-club`}
			>
				{shortCall ? "올인 콜" : "콜"} {call > 0 && call.toLocaleString()}
			</button>
			<button
				type="button"
				disabled={!canRaise && !shoveOnly}
				onClick={() => (shoveOnly ? send({ type: "allIn" }) : setRaising(true))}
				className={`${btn} border-brass bg-brass text-felt-deep`}
			>
				{shoveOnly ? `올인 ${max.toLocaleString()}` : raiseLabel}
			</button>
			<button
				type="button"
				disabled={!can("check")}
				onClick={() => send({ type: "check" })}
				className={`${btn} border-club bg-club`}
			>
				체크
			</button>
			<button
				type="button"
				onClick={() => send({ type: "fold" })}
				className={`${btn} bg-heart`}
			>
				폴드
			</button>
		</div>
	);
}
