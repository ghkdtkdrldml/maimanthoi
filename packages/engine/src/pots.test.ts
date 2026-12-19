import { describe, expect, it } from "vitest";
import { seededRng } from "./deck.ts";
import { applyAction, createHand, type HandState } from "./hand.ts";
import { tablePots } from "./settle.ts";

function start(...stacks: number[]): HandState {
	return createHand(
		{ smallBlind: 1, bigBlind: 2, buttonSeat: 0, runItTwice: true },
		stacks.map((stack, i) => ({ playerId: `p${i}`, seat: i, stack })),
		seededRng(1),
	).state;
}

describe("tablePots", () => {
	it("3인 올인: 메인·사이드로 나누고, 혼자 남은 초과분은 뺀다", () => {
		let s = start(1000, 300, 500);
		for (const id of ["p0", "p1", "p2"])
			s = applyAction(s, id, { type: "allIn" }).state;
		expect(s.runoutPending).toBe(true);
		const pots = tablePots(s.players);
		expect(pots).toEqual([900, 400]);
		const total = s.players.reduce((a, p) => a + p.committed, 0);
		// p0이 돌려받을 500을 더하면 전체 팟
		expect(pots.reduce((a, b) => a + b, 0) + 500).toBe(total);
	});

	it("이번 스트리트 베팅은 아직 팟에 넣지 않는다", () => {
		let s = start(100, 100, 100);
		expect(tablePots(s.players)).toEqual([]);
		s = applyAction(s, "p0", { type: "raise", amount: 10 }).state;
		s = applyAction(s, "p1", { type: "fold" }).state;
		s = applyAction(s, "p2", { type: "call" }).state;
		// 플랍: 폴드한 SB 1칩도 메인에 들어간다
		expect(s.street).toBe("flop");
		expect(tablePots(s.players)).toEqual([21]);
	});
});
