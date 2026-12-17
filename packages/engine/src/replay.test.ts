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
import { recordRng, replay } from "./replay.ts";

it("랜덤 300판: 저장한 난수와 이벤트로 재생한 최종 상태가 원본과 같다", () => {
	const rng = seededRng(77);
	for (let hand = 0; hand < 300; hand++) {
		const n = 2 + rng.int(8);
		const seats = Array.from({ length: n }, (_, i) => ({
			playerId: `p${i}`,
			seat: i,
			stack: 1 + rng.int(300),
		}));
		const config = {
			smallBlind: 1,
			bigBlind: 2,
			buttonSeat: rng.int(n),
			runItTwice: rng.int(2) === 1,
			bounty: rng.int(2) * 4,
		};
		const rec = recordRng(rng);
		let { state, events } = createHand(config, seats, rec.rng);
		const log: HandEvent[] = [...events];
		while (state.toAct !== null) {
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
			({ state, events } = applyAction(state, id, action));
			log.push(...events);
			if (state.runoutPending) {
				({ state, events } = runOut(state, rng.int(2) === 1 ? 2 : 1));
				log.push(...events);
			}
		}
		// JSON 왕복: DB에 Json으로 저장했다 읽은 것과 같은 조건
		const saved = JSON.parse(JSON.stringify({ draws: rec.draws, log }));
		expect(replay(config, saved.draws, saved.log)).toEqual(state);
	}
});

it("난수 기록이 다르면 거부한다", () => {
	const rec = recordRng(seededRng(1));
	const { events } = createHand(
		{ smallBlind: 1, bigBlind: 2, buttonSeat: 0 },
		[
			{ playerId: "a", seat: 0, stack: 100 },
			{ playerId: "b", seat: 1, stack: 100 },
		],
		rec.rng,
	);
	expect(() =>
		replay({ smallBlind: 1, bigBlind: 2, buttonSeat: 0 }, [], events),
	).toThrow();
});
