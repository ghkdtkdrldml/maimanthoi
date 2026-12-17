import { describe, expect, it } from "vitest";
import type { Card } from "./card.ts";
import { type Rng, seededRng } from "./deck.ts";
import {
	type Action,
	applyAction,
	createHand,
	getLegalActions,
	type HandEvent,
	type HandState,
} from "./hand.ts";

const cfg = (buttonSeat: number) => ({
	smallBlind: 1,
	bigBlind: 2,
	buttonSeat,
});
const seats = (...stacks: number[]) =>
	stacks.map((stack, i) => ({ playerId: `p${i}`, seat: i, stack }));
/** 셔플하지 않는 RNG: 덱이 createDeck 순서 그대로 */
const identity: Rng = { int: (max) => max - 1 };

const toActId = (s: HandState) =>
	s.toAct === null ? null : s.players[s.toAct]?.id;
function play(state: HandState, ...steps: [string, Action][]) {
	const events: HandEvent[] = [];
	for (const [id, action] of steps) {
		const r = applyAction(state, id, action);
		state = r.state;
		events.push(...r.events);
	}
	return { state, events };
}
const stacks = (s: HandState) => s.players.map((p) => p.stack);

describe("블라인드와 순서", () => {
	it("헤즈업: 버튼이 SB이고 프리플롭 먼저, 플롭부터는 BB가 먼저", () => {
		const { state, events } = createHand(cfg(0), seats(100, 100), seededRng(1));
		expect(events.filter((e) => e.type === "postBlind")).toEqual([
			{ type: "postBlind", playerId: "p0", blind: "sb", amount: 1 },
			{ type: "postBlind", playerId: "p1", blind: "bb", amount: 2 },
		]);
		expect(toActId(state)).toBe("p0");
		const r = play(state, ["p0", { type: "call" }], ["p1", { type: "check" }]);
		expect(r.state.street).toBe("flop");
		expect(r.state.board).toHaveLength(3);
		expect(toActId(r.state)).toBe("p1");
	});

	it("postBB: 블라인드를 놓친 사람은 자리에서 BB를 내고, 콜이 없으면 체크 옵션을 받는다", () => {
		const s = seats(100, 100, 100, 100).map((x) =>
			x.playerId === "p0" || x.playerId === "p3" ? { ...x, postBB: true } : x,
		);
		// 버튼 1, SB 2, BB 3(이미 BB라 추가로 내지 않음), p0은 UTG에서 BB를 낸다
		const { state, events } = createHand(cfg(1), s, seededRng(3));
		expect(events.filter((e) => e.type === "postBlind")).toEqual([
			{ type: "postBlind", playerId: "p2", blind: "sb", amount: 1 },
			{ type: "postBlind", playerId: "p3", blind: "bb", amount: 2 },
			{ type: "postBlind", playerId: "p0", blind: "bb", amount: 2 },
		]);
		expect(state.currentBet).toBe(2);
		expect(toActId(state)).toBe("p0");
		expect(getLegalActions(state, "p0").actions).toContain("check");
		const r = play(
			state,
			["p0", { type: "check" }],
			["p1", { type: "call" }],
			["p2", { type: "call" }],
			["p3", { type: "check" }],
		);
		expect(r.state.street).toBe("flop");
		expect(r.state.players.map((p) => p.committed)).toEqual([2, 2, 2, 2]);
	});

	it("3인: 버튼 다음이 SB, 프리플롭은 버튼부터, 플롭은 SB부터", () => {
		const { state } = createHand(cfg(1), seats(100, 100, 100), seededRng(2));
		expect(state.players.map((p) => p.bet)).toEqual([2, 0, 1]);
		expect(toActId(state)).toBe("p1");
		const r = play(state, ["p1", { type: "call" }], ["p2", { type: "call" }]);
		expect(toActId(r.state)).toBe("p0"); // BB 옵션
		expect(getLegalActions(r.state, "p0").actions).toEqual([
			"fold",
			"check",
			"raise",
			"allIn",
		]);
		const f = play(r.state, ["p0", { type: "check" }]);
		expect(f.state.street).toBe("flop");
		expect(toActId(f.state)).toBe("p2");
	});

	it("홀카드 2장씩, 보드와 겹치지 않음", () => {
		const { state } = createHand(
			cfg(0),
			seats(100, 100, 100, 100),
			seededRng(3),
		);
		const all = [...state.players.flatMap((p) => p.hole), ...state.deck];
		expect(state.players.every((p) => p.hole.length === 2)).toBe(true);
		expect(new Set(all).size).toBe(52);
	});
});

describe("베팅", () => {
	it("최소 레이즈는 직전 증가분 이상", () => {
		const { state } = createHand(cfg(0), seats(100, 100, 100), seededRng(4));
		expect(getLegalActions(state, "p0").minRaiseTo).toBe(4);
		expect(() =>
			applyAction(state, "p0", { type: "raise", amount: 3 }),
		).toThrow();
		const r = play(state, ["p0", { type: "raise", amount: 6 }]);
		expect(getLegalActions(r.state, "p1").minRaiseTo).toBe(10);
	});

	it("차례가 아닌 플레이어와 체크 불가 상황은 거부", () => {
		const { state } = createHand(cfg(0), seats(100, 100, 100), seededRng(5));
		expect(() => applyAction(state, "p1", { type: "fold" })).toThrow();
		expect(() => applyAction(state, "p0", { type: "check" })).toThrow();
	});

	it("불완전 레이즈는 이미 행동한 사람에게 레이즈를 다시 열지 않는다", () => {
		// 버튼 p0, SB p1, BB p2. p0가 먼저 100, p1이 120 올인(20만 올림)
		const { state } = createHand(
			cfg(0),
			seats(500, 120, 500, 500),
			seededRng(10),
		);
		const r = play(
			state,
			["p3", { type: "fold" }],
			["p0", { type: "raise", amount: 100 }],
			["p1", { type: "allIn" }],
		);
		// 아직 행동 안 한 p2는 레이즈 가능, 최소는 120 + 98
		expect(getLegalActions(r.state, "p2").actions).toContain("raise");
		expect(getLegalActions(r.state, "p2").minRaiseTo).toBe(218);
		const c = play(r.state, ["p2", { type: "call" }]);
		expect(getLegalActions(c.state, "p0").actions).toEqual(["fold", "call"]);
	});

	it("불완전 올인이 쌓여 정식 레이즈 크기가 되면 다시 열린다", () => {
		const { state } = createHand(
			cfg(0),
			seats(500, 60, 100, 500),
			seededRng(11),
		);
		// 버튼 p0, SB p1, BB p2, 첫 행동 p3
		const r = play(
			state,
			["p3", { type: "raise", amount: 50 }], // 증가분 48
			["p0", { type: "fold" }],
			["p1", { type: "allIn" }], // 60: +10
			["p2", { type: "allIn" }], // 100: p3 기준 +50 ≥ 48
		);
		expect(getLegalActions(r.state, "p3").actions).toContain("raise");
	});

	it("입력 상태를 바꾸지 않는다", () => {
		const { state } = createHand(cfg(0), seats(100, 100), seededRng(6));
		const before = structuredClone(state);
		applyAction(state, "p0", { type: "raise", amount: 10 });
		expect(state).toEqual(before);
	});
});

describe("종료와 분배", () => {
	it("모두 폴드하면 쇼다운 없이 BB가 블라인드를 가져간다", () => {
		const { state } = createHand(cfg(0), seats(100, 100, 100), seededRng(7));
		const r = play(state, ["p0", { type: "fold" }], ["p1", { type: "fold" }]);
		expect(r.state.street).toBe("complete");
		expect(stacks(r.state)).toEqual([100, 99, 101]);
		expect(r.events.some((e) => e.type === "showdown")).toBe(false);
	});

	it("쇼다운에서 높은 패가 팟을 가져간다", () => {
		const { state: s0 } = createHand(cfg(0), seats(100, 100), seededRng(8));
		const s = structuredClone(s0);
		const [a, b] = s.players as [
			HandState["players"][0],
			HandState["players"][0],
		];
		a.hole = ["As", "Ah"];
		b.hole = ["7c", "2d"];
		s.deck = ["Kd", "9s", "4c", "3h", "Jc"] satisfies Card[];
		const r = play(
			s,
			["p0", { type: "call" }],
			["p1", { type: "check" }],
			...(["flop", "turn", "river"].flatMap(() => [
				["p1", { type: "check" }],
				["p0", { type: "check" }],
			]) as [string, Action][]),
		);
		expect(r.state.board).toEqual(["Kd", "9s", "4c", "3h", "Jc"]);
		expect(stacks(r.state)).toEqual([102, 98]);
		expect(r.events.find((e) => e.type === "showdown")).toBeTruthy();
	});

	it("보드가 이기면 팟을 나눈다", () => {
		// 셔플 없는 덱: 홀카드 2c4c / 3c5c, 보드 6c~Tc 스트레이트 플러시
		const { state } = createHand(cfg(0), seats(100, 100), identity);
		const r = play(state, ["p0", { type: "allIn" }], ["p1", { type: "allIn" }]);
		expect(r.state.street).toBe("complete");
		expect(stacks(r.state)).toEqual([100, 100]);
		expect(r.events.some((e) => e.type === "reveal")).toBe(true);
	});

	it("콜되지 않은 초과 투입분은 돌려받는다", () => {
		const { state } = createHand(cfg(0), seats(100, 30), seededRng(9));
		const r = play(state, ["p0", { type: "allIn" }], ["p1", { type: "allIn" }]);
		expect(stacks(r.state).reduce((x, y) => x + y)).toBe(130);
		expect(r.state.players[0]?.stack).toBeGreaterThanOrEqual(70);
	});
});
