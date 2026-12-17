import { expect, it } from "vitest";
import { seededRng } from "./deck.ts";
import {
	type Action,
	applyAction,
	createHand,
	getLegalActions,
	type HandEvent,
	runOut,
} from "./hand.ts";

it("랜덤 액션 1000판: 에러 없이 끝나고 칩 합계 보존", () => {
	const rng = seededRng(2026);
	let showdowns = 0;
	let sidePots = 0;
	for (let hand = 0; hand < 1000; hand++) {
		const n = 2 + rng.int(8);
		const seats = Array.from({ length: n }, (_, i) => ({
			playerId: `p${i}`,
			seat: i * 2,
			stack: 1 + rng.int(300),
		}));
		const total = seats.reduce((a, s) => a + s.stack, 0);
		const bb = 2 + rng.int(4);
		let { state, events } = createHand(
			{
				smallBlind: bb >> 1,
				bigBlind: bb,
				buttonSeat: seats[rng.int(n)]?.seat ?? 0,
				runItTwice: rng.int(2) === 1,
				bounty: rng.int(3) * bb,
			},
			seats,
			rng,
		);
		const log: HandEvent[] = [...events];
		for (let step = 0; state.toAct !== null; step++) {
			if (step > 500) throw new Error("핸드가 끝나지 않음");
			const id = state.players[state.toAct]?.id ?? "";
			const legal = getLegalActions(state, id);
			const type = legal.actions[rng.int(legal.actions.length)] ?? "fold";
			const action: Action =
				type === "bet" || type === "raise"
					? {
							type,
							amount:
								legal.minRaiseTo +
								rng.int(legal.maxRaiseTo - legal.minRaiseTo + 1),
						}
					: { type };
			const r = applyAction(state, id, action);
			state = r.state;
			log.push(...r.events);
		}
		if (state.runoutPending) {
			const r = runOut(state, rng.int(2) === 1 ? 2 : 1);
			state = r.state;
			log.push(...r.events);
		}
		expect(state.street).toBe("complete");
		expect(state.players.reduce((a, p) => a + p.stack, 0)).toBe(total);
		expect(
			state.players.every((p) => Number.isInteger(p.stack) && p.stack >= 0),
		).toBe(true);
		expect(log.at(-1)?.type).toBe("handEnd");
		if (log.some((e) => e.type === "showdown")) showdowns++;
		if (log.filter((e) => e.type === "potAwarded").length > 1) sidePots++;
	}
	expect(showdowns).toBeGreaterThan(50);
	// 랜덤 스택이라 사이드팟·초과분 반환이 실제로 흐름 안에서 나온다
	expect(sidePots).toBeGreaterThan(50);
});
