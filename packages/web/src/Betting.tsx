import { useEffect, useState } from "react";
import type { HandView, PlayerActionPayload, RoomState } from "shared";
import { ActionBar } from "./ActionBar.tsx";

type PreType = "check" | "checkFold" | "call" | "fold";
/** 미리 고른 액션과 고를 때의 베팅 총액 */
export interface Pre {
	type: PreType;
	bet: number;
}

/** 고른 뒤 상황이 바뀐 것을 반영한 지금의 선택. 베팅이 생기면 체크/폴드는 폴드가 되고 체크는 풀린다. 레이즈가 나오면 콜은 풀린다 */
export function currentPre(
	pre: Pre | null,
	currentBet: number,
	myBet: number,
): PreType | null {
	if (!pre || currentBet <= myBet) return pre?.type ?? null;
	if (pre.type === "checkFold") return "fold";
	if (pre.type === "check") return null;
	if (pre.type === "call" && pre.bet !== currentBet) return null;
	return pre.type;
}

/** 내 차례가 됐을 때 보낼 액션. 콜 금액이 스택 이상이면 서버는 call 대신 allIn만 허용한다 */
export function autoAction(
	pre: PreType | null,
	legal: NonNullable<HandView["legal"]>,
) {
	if (!pre) return null;
	if (pre === "checkFold") return "check";
	if (pre === "call" && !legal.actions.includes("call")) return "allIn";
	return pre;
}

/** 내 차례면 액션 바(미리 골랐으면 바로 보냄), 아니면 미리 고르는 버튼. 스트리트마다 key로 새로 만든다 */
export function Betting({
	room,
	hand,
	act,
}: {
	room: RoomState;
	hand: HandView;
	act: (p: PlayerActionPayload) => void;
}) {
	const [picked, setPicked] = useState<Pre | null>(null);
	const { legal, handId, currentBet } = hand;
	const me = hand.players.find((p) => p.playerId === room.you);
	const seat = room.seats.find((s) => s.playerId === room.you);
	const paused = room.pausedAt !== null;
	const pre = currentPre(picked, currentBet, me?.bet ?? 0);
	const auto = legal && !paused ? autoAction(pre, legal) : null;
	// 내가 행동하면 고른 것은 끝난 일이다
	const send = (p: PlayerActionPayload) => {
		setPicked(null);
		act(p);
	};
	// biome-ignore lint/correctness/useExhaustiveDependencies: 보낼 액션이 정해진 순간 한 번만 보낸다
	useEffect(() => {
		if (auto) send({ type: auto, handId });
	}, [auto, handId]);

	if (!hand.toAct || !me || me.folded || me.allIn) return null;
	// 일어나거나 자리를 비우면 서버가 대신 체크/폴드한다
	if (!seat || seat.leaving || seat.sittingOut) return null;
	if (legal)
		return paused || auto ? null : (
			<ActionBar
				hand={hand}
				legal={legal}
				step={room.settings.bigBlind}
				act={send}
			/>
		);

	const toCall = Math.min(currentBet - me.bet, me.stack);
	const options: { type: PreType; label: string; color: string }[] =
		toCall > 0
			? [
					{
						type: "call",
						label: `콜 ${toCall.toLocaleString()}`,
						color: "border-club has-checked:bg-club",
					},
					{
						type: "fold",
						label: "폴드",
						color: "border-heart has-checked:bg-heart",
					},
				]
			: [
					{
						type: "check",
						label: "체크",
						color: "border-club has-checked:bg-club",
					},
					{
						type: "checkFold",
						label: "체크/폴드",
						color: "border-heart has-checked:bg-heart",
					},
				];
	return (
		<fieldset aria-label="미리 액션 고르기" className="grid grid-cols-2 gap-2">
			{options.map((o) => (
				<label
					key={o.type}
					className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border-2 font-semibold ${o.color}`}
				>
					<input
						type="checkbox"
						checked={pre === o.type}
						onChange={(e) =>
							setPicked(
								e.target.checked ? { type: o.type, bet: currentBet } : null,
							)
						}
						className="h-5 w-5 accent-brass"
					/>
					{o.label}
				</label>
			))}
		</fieldset>
	);
}
