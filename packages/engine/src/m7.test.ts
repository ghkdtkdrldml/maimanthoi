import { describe, expect, it } from "vitest";
import type { Card } from "./card.ts";
import { createDeck, seededRng } from "./deck.ts";
import {
	type Action,
	applyAction,
	createHand,
	type HandConfig,
	type HandEvent,
	type HandState,
	runOut,
} from "./hand.ts";

const seats = (...stacks: number[]) =>
	stacks.map((stack, i) => ({ playerId: `p${i}`, seat: i, stack }));

/** 홀카드와 덱 앞쪽(나올 보드 순서)을 정해 둔다 */
function rig(
	config: Partial<HandConfig>,
	stacks: number[],
	holes: Card[][],
	next: Card[] = [],
): HandState {
	const { state } = createHand(
		{ smallBlind: 1, bigBlind: 2, buttonSeat: 0, ...config },
		seats(...stacks),
		seededRng(1),
	);
	const s = structuredClone(state);
	s.players.forEach((p, i) => {
		p.hole = holes[i] as Card[];
	});
	const used = new Set([...holes.flat(), ...next]);
	s.deck = [...next, ...createDeck().filter((c) => !used.has(c))];
	return s;
}
function play(state: HandState, ...steps: [string, Action][]) {
	const events: HandEvent[] = [];
	for (const [id, action] of steps) {
		const r = applyAction(state, id, action);
		state = r.state;
		events.push(...r.events);
	}
	return { state, events };
}
const total = (s: HandState) => s.players.reduce((a, p) => a + p.stack, 0);

describe("런잇트와이스", () => {
	// 버튼 p0, SB p1, BB p2. 팟 203(홀수): p0 콜 3 후 폴드, p1·p2 100씩
	const board1: Card[] = ["2c", "7d", "9h", "Js", "3s"]; // AA 승
	const board2: Card[] = ["Kd", "4c", "5h", "8s", "Tc"]; // KK 셋 승
	const allIn = () =>
		play(
			rig(
				{ bigBlind: 3, runItTwice: true },
				[100, 100, 100],
				[
					["4d", "6d"],
					["As", "Ah"],
					["Ks", "Kh"],
				],
				[...board1, ...board2],
			),
			["p0", { type: "call" }],
			["p1", { type: "allIn" }],
			["p2", { type: "allIn" }],
			["p0", { type: "fold" }],
		);

	it("올인으로 베팅이 끝나면 공개 후 runOut을 기다린다", () => {
		const { state, events } = allIn();
		expect(state.runoutPending).toBe(true);
		expect(state.toAct).toBeNull();
		expect(state.street).toBe("preflop");
		expect(state.board).toEqual([]);
		expect(events.at(-1)?.type).toBe("reveal");
		expect(() => applyAction(state, "p1", { type: "check" })).toThrow();
	});

	it("두 번 돌리면 보드마다 팟을 반씩 나누고 홀수 칩은 첫 보드로", () => {
		const { state } = allIn();
		const r = runOut(state, 2);
		expect(r.state.street).toBe("complete");
		expect(r.state.board).toEqual(board1);
		expect(r.state.board2).toEqual(board2);
		expect(
			r.events.filter((e) => e.type === "street" && e.run === 2),
		).toHaveLength(3);
		expect(r.events.filter((e) => e.type === "showdown")).toHaveLength(2);
		const pots = r.events.filter((e) => e.type === "potAwarded");
		expect(pots.map((e) => [e.amount, e.winners[0]?.playerId, e.run])).toEqual([
			[102, "p1", undefined],
			[101, "p2", 2],
		]);
		expect(r.state.players.map((p) => p.stack)).toEqual([97, 102, 101]);
		expect(total(r.state)).toBe(300);
	});

	it("한 번만 돌리면 보통 런아웃과 같다", () => {
		const r = runOut(allIn().state, 1);
		expect(r.state.board).toEqual(board1);
		expect(r.state.board2).toBeNull();
		expect(r.state.players.map((p) => p.stack)).toEqual([97, 203, 0]);
		expect(() => runOut(r.state, 1)).toThrow();
	});

	it("플랍에서 올인하면 두 번째 보드는 플랍을 공유하고 턴·리버만 새로 뽑는다", () => {
		const s = play(
			rig(
				{ runItTwice: true },
				[50, 50],
				[
					["As", "Ah"],
					["Ks", "Kh"],
				],
				["2c", "7d", "9h", "3s", "4s", "Kd", "5c"],
			),
			["p0", { type: "call" }],
			["p1", { type: "check" }],
			["p1", { type: "allIn" }],
			["p0", { type: "allIn" }],
		).state;
		expect(s.runoutPending).toBe(true);
		const r = runOut(s, 2);
		expect(r.state.board).toEqual(["2c", "7d", "9h", "3s", "4s"]);
		expect(r.state.board2).toEqual(["2c", "7d", "9h", "Kd", "5c"]);
		expect(r.state.players.map((p) => p.stack)).toEqual([50, 50]);
	});

	it("남는 칩 반환 층은 나누지 않는다", () => {
		const s = play(
			rig(
				{ runItTwice: true },
				[100, 60],
				[
					["As", "Ah"],
					["Ks", "Kh"],
				],
				[...board1, ...board2],
			),
			["p0", { type: "allIn" }],
			["p1", { type: "allIn" }],
		).state;
		const r = runOut(s, 2);
		const pots = r.events.filter((e) => e.type === "potAwarded");
		expect(pots.map((e) => e.amount)).toEqual([60, 60, 40]);
		expect(r.state.players.map((p) => p.stack)).toEqual([100, 60]);
	});
});

describe("7-2 바운티", () => {
	// 버튼 p0 레이즈, SB·BB 폴드
	const foldWin = (hole: Card[], stacks = [100, 100, 100], bounty = 4) =>
		play(
			rig({ bounty }, stacks, [hole, ["As", "Ah"], ["Ks", "Kh"]]),
			["p0", { type: "raise", amount: 6 }],
			["p1", { type: "fold" }],
			["p2", { type: "fold" }],
		);

	it("폴드 승리여도 발동하고 카드를 받은 모두가 낸다", () => {
		const { state, events } = foldWin(["7c", "2d"]);
		expect(events.find((e) => e.type === "bounty")).toEqual({
			type: "bounty",
			playerId: "p0",
			cards: ["7c", "2d"],
			paid: [
				{ playerId: "p1", amount: 4 },
				{ playerId: "p2", amount: 4 },
			],
		});
		expect(state.players.map((p) => p.stack)).toEqual([111, 95, 94]);
		const end = events.at(-1);
		expect(end?.type === "handEnd" && end.stacks.p0).toBe(111);
	});

	it("스택이 모자라면 있는 만큼만 낸다", () => {
		const { state } = foldWin(["2h", "7s"], [100, 100, 3]);
		expect(state.players.map((p) => p.stack)).toEqual([108, 95, 0]);
	});

	it("수티드, 꺼짐, 다른 패는 발동하지 않는다", () => {
		for (const [hole, bounty] of [
			[["7c", "2c"], 4],
			[["7c", "2d"], 0],
			[["7c", "3d"], 4],
		] as [Card[], number][]) {
			const { events } = foldWin(hole, undefined, bounty);
			expect(events.some((e) => e.type === "bounty")).toBe(false);
		}
	});

	it("메인팟을 나눠 가지면 발동하지 않는다", () => {
		const { events } = play(
			rig(
				{ bounty: 4 },
				[100, 100],
				[
					["7c", "2d"],
					["7h", "2s"],
				],
				["Ac", "Kd", "Qh", "Js", "Ts"],
			),
			["p0", { type: "allIn" }],
			["p1", { type: "allIn" }],
		);
		expect(events.filter((e) => e.type === "potAwarded")).toHaveLength(1);
		expect(events.some((e) => e.type === "bounty")).toBe(false);
	});

	it("쇼다운으로 이겨도 발동한다", () => {
		const { state, events } = play(
			rig(
				{ bounty: 10 },
				[100, 100],
				[
					["7c", "2d"],
					["Ks", "Qh"],
				],
				["7h", "7s", "3c", "4d", "9h"],
			),
			["p0", { type: "allIn" }],
			["p1", { type: "allIn" }],
		);
		expect(events.some((e) => e.type === "bounty")).toBe(true);
		expect(state.players.map((p) => p.stack)).toEqual([200, 0]);
	});
});
