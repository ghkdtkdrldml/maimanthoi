import type { Rng } from "./deck.ts";
import { applyAction, createHand, runOut } from "./hand.ts";
import type { Action, HandConfig, HandEvent, HandState } from "./types.ts";

/** 셔플에 쓴 난수를 기록한다. 이 기록과 이벤트 로그만으로 핸드를 다시 만든다 */
export function recordRng(rng: Rng): { rng: Rng; draws: number[] } {
	const draws: number[] = [];
	return {
		draws,
		rng: {
			int(max) {
				const n = rng.int(max);
				draws.push(n);
				return n;
			},
		},
	};
}

/** 저장된 설정·난수·이벤트로 핸드를 처음부터 다시 진행한 최종 상태 */
export function replay(
	config: HandConfig,
	draws: readonly number[],
	events: readonly HandEvent[],
): HandState {
	const start = events[0];
	if (start?.type !== "handStart")
		throw new Error("log must start with handStart");
	let i = 0;
	const rng: Rng = {
		int(max) {
			const n = draws[i++];
			if (n === undefined || n >= max) throw new Error("draws mismatch");
			return n;
		},
	};
	let { state } = createHand(config, start.players, rng);
	const twice = events.some((e) => e.type === "street" && e.run === 2);
	for (const e of events) {
		if (e.type !== "action") continue;
		const action: Action =
			e.action === "bet" || e.action === "raise"
				? { type: e.action, amount: e.to }
				: { type: e.action };
		state = applyAction(state, e.playerId, action).state;
		if (state.runoutPending) state = runOut(state, twice ? 2 : 1).state;
	}
	return state;
}
