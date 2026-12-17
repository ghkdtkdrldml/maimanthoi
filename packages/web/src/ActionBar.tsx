import { useEffect, useState } from "react";
import type { HandView, PlayerActionPayload } from "shared";

const btn =
	"min-h-11 rounded-lg px-4 font-semibold disabled:opacity-40 disabled:cursor-not-allowed";

/** legal은 서버가 준 값. 화면은 버튼을 켜고 끌 뿐이고 서버가 다시 검증한다 */
export function ActionBar({
	hand,
	act,
}: {
	hand: HandView;
	act: (p: PlayerActionPayload) => void;
}) {
	const legal = hand.legal;
	const can = (a: string) => legal?.actions.includes(a as never) ?? false;
	const raiseType = can("bet") ? "bet" : "raise";
	const canRaise = can("bet") || can("raise");
	const min = legal?.minRaiseTo ?? 0;
	const max = legal?.maxRaiseTo ?? 0;
	const [amount, setAmount] = useState(min);
	useEffect(() => setAmount(min), [min]);

	const send = (p: { type: PlayerActionPayload["type"]; amount?: number }) =>
		act({ ...p, handId: hand.handId } as PlayerActionPayload);
	const raiseTo = (to: number) => {
		if (to >= max) send({ type: "allIn" });
		else send({ type: raiseType, amount: to });
	};

	// 프리셋: 팟 비율 레이즈. 콜한 뒤의 팟 기준
	const me = hand.players.find((p) => p.playerId === hand.toAct);
	const call = legal?.callAmount ?? 0;
	const current = (me?.bet ?? 0) + call;
	const potAfterCall = hand.pot + call;
	const clamp = (v: number) => Math.max(min, Math.min(max, Math.round(v)));
	const presets = [
		{ label: "½ 팟", to: clamp(current + potAfterCall / 2) },
		{ label: "팟", to: clamp(current + potAfterCall) },
		{ label: "올인", to: max },
	];

	if (!legal)
		return (
			<p className="py-3 text-center text-sm text-muted">
				{hand.street === "complete" ? "다음 핸드를 기다리는 중" : "상대 차례"}
			</p>
		);

	return (
		<div className="flex flex-col gap-2">
			{canRaise && (
				<div className="flex items-center gap-2">
					<input
						type="range"
						aria-label="레이즈 금액"
						min={min}
						max={max}
						value={amount}
						onChange={(e) => setAmount(Number(e.target.value))}
						className="h-11 flex-1 accent-brass"
					/>
					<input
						type="number"
						aria-label="레이즈 금액 직접 입력"
						min={min}
						max={max}
						value={amount}
						onChange={(e) => setAmount(Number(e.target.value))}
						className="min-h-11 w-20 rounded bg-black/40 px-2 text-right"
					/>
				</div>
			)}
			{canRaise && (
				<div className="flex gap-2">
					{presets.map((p) => (
						<button
							key={p.label}
							type="button"
							onClick={() => setAmount(p.to)}
							className="min-h-11 flex-1 rounded-lg border border-brass/50 text-sm text-brass"
						>
							{p.label}
						</button>
					))}
				</div>
			)}
			<div className="flex gap-2">
				<button
					type="button"
					onClick={() => send({ type: "fold" })}
					className={`${btn} flex-1 bg-black/50`}
				>
					폴드
				</button>
				{can("check") && (
					<button
						type="button"
						onClick={() => send({ type: "check" })}
						className={`${btn} flex-1 bg-ink text-felt-deep`}
					>
						체크
					</button>
				)}
				{can("call") && (
					<button
						type="button"
						onClick={() => send({ type: "call" })}
						className={`${btn} flex-1 bg-ink text-felt-deep`}
					>
						콜 {call}
					</button>
				)}
				{canRaise ? (
					<button
						type="button"
						onClick={() => raiseTo(clamp(amount))}
						className={`${btn} flex-1 bg-brass text-felt-deep`}
					>
						{clamp(amount) >= max
							? `올인 ${max}`
							: `${raiseType === "bet" ? "벳" : "레이즈"} ${clamp(amount)}`}
					</button>
				) : (
					can("allIn") && (
						<button
							type="button"
							onClick={() => send({ type: "allIn" })}
							className={`${btn} flex-1 bg-brass text-felt-deep`}
						>
							올인 {max}
						</button>
					)
				)}
			</div>
		</div>
	);
}
