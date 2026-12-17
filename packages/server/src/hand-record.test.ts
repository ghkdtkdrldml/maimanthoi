import { applyAction, createHand, type HandEvent, seededRng } from "engine";
import { expect, it } from "vitest";
import { summarize } from "./hand-record.ts";

function play(actions: [string, Parameters<typeof applyAction>[2]][]) {
	let { state, events } = createHand(
		{ smallBlind: 1, bigBlind: 2, buttonSeat: 0 },
		["a", "b", "c"].map((id, seat) => ({ playerId: id, seat, stack: 100 })),
		seededRng(5),
	);
	const log: HandEvent[] = [...events];
	for (const [id, action] of actions) {
		({ state, events } = applyAction(state, id, action));
		log.push(...events);
	}
	return log;
}

it("VPIP·PFR: 레이즈한 사람은 둘 다, 콜은 VPIP만, BB 체크는 아무것도 아니다", () => {
	// 버튼 a, SB b, BB c. 프리플랍은 a부터
	const log = play([
		["a", { type: "raise", amount: 6 }],
		["b", { type: "call" }],
		["c", { type: "fold" }],
		["b", { type: "check" }],
		["a", { type: "bet", amount: 10 }],
		["b", { type: "fold" }],
	]);
	const [a, b, c] = summarize(log);
	expect([a?.vpip, a?.pfr, a?.won]).toEqual([true, true, true]);
	expect([b?.vpip, b?.pfr, b?.won]).toEqual([true, false, false]);
	expect([c?.vpip, c?.pfr, c?.endStack]).toEqual([false, false, 98]);
	expect(a?.holeCards).toMatch(/^([2-9TJQKA][cdhs]){2}$/);
	expect(a?.showdown).toBe(false);
});

it("쇼다운까지 가면 showdown 표시, 칩 합계 보존", () => {
	const log = play([
		["a", { type: "call" }],
		["b", { type: "call" }],
		["c", { type: "check" }],
		...["flop", "turn", "river"].flatMap(
			() =>
				[
					["b", { type: "check" }],
					["c", { type: "check" }],
					["a", { type: "check" }],
				] as [string, { type: "check" }][],
		),
	]);
	const lines = summarize(log);
	expect(lines.every((l) => l.showdown)).toBe(true);
	expect(lines.reduce((s, l) => s + l.endStack, 0)).toBe(300);
	expect(lines.some((l) => l.won)).toBe(true);
});
