import type { Card, HandEvent } from "engine";
import { DEFAULT_SETTINGS, type RoomState, RUNOUT_STEP_MS } from "shared";
import { afterEach, expect, it, vi } from "vitest";
import { present, sweepOf } from "./present.ts";
import { useStore } from "./store.ts";

afterEach(() => vi.useRealTimers());

const board: Card[] = ["2c", "7d", "9h", "Ks", "As"];
// A가 100 올인, B가 300 올인 → B에게 200 반환, 메인 200은 A
const room: RoomState = {
	seq: 1,
	serverTime: Date.now(),
	roomId: "r",
	you: "a",
	hostId: "a",
	started: true,
	hostOnline: true,
	pausedAt: null,
	pauseAfterHand: false,
	settings: { ...DEFAULT_SETTINGS, buyIn: 300 },
	seats: [],
	spectators: [],
	hand: {
		handId: "h",
		street: "complete",
		board,
		pot: 400,
		pots: [],
		buttonSeat: 0,
		toAct: null,
		deadline: null,
		legal: null,
		made: null,
		equity: null,
		board2: null,
		rit: null,
		players: [
			{
				playerId: "a",
				seat: 0,
				stack: 200,
				bet: 0,
				committed: 100,
				folded: false,
				allIn: true,
				shown: true,
				hole: ["Ah", "Ad"],
			},
			{
				playerId: "b",
				seat: 1,
				stack: 200,
				bet: 0,
				committed: 300,
				folded: false,
				allIn: true,
				shown: true,
				hole: ["Kh", "Kd"],
			},
		],
	},
};
const events: HandEvent[] = [
	{ type: "reveal", hands: [] },
	{ type: "street", street: "flop", cards: board.slice(0, 3) },
	{ type: "street", street: "turn", cards: [board[3] as Card] },
	{ type: "street", street: "river", cards: [board[4] as Card] },
	{
		type: "showdown",
		hands: [{ playerId: "a", cards: ["Ah", "Ad"], category: "full-house" }],
		mucked: ["b"],
	},
	{
		type: "potAwarded",
		amount: 200,
		winners: [{ playerId: "a", amount: 200 }],
	},
	{
		type: "potAwarded",
		amount: 200,
		winners: [{ playerId: "b", amount: 200 }],
	},
];

it("올인 런아웃은 3-1-1로 펼치고 칩과 승자는 마지막에 보여준다", () => {
	vi.useFakeTimers();
	present(room, events);
	const s = () => useStore.getState();
	expect(s().room?.hand?.board).toEqual([]);
	expect(s().room?.hand?.players.map((p) => p.stack)).toEqual([0, 0]);
	expect(s().winners).toEqual({});

	const lengths: number[] = [];
	for (let t = 0; t < 3; t++) {
		vi.advanceTimersByTime(RUNOUT_STEP_MS);
		lengths.push(s().room?.hand?.board.length ?? -1);
	}
	expect(lengths).toEqual([3, 4, 5]);
	// 반환받은 B는 승자가 아니다. A의 순이익은 200 - 100
	expect(s().winners).toEqual({ a: 100 });
	expect(s().madeHands).toEqual({ a: "풀하우스", b: "먹" });
	expect(s().room).toBe(room);
});

it("런아웃이 없으면 바로 반영하고, 새 스냅샷이 오면 진행 중 연출을 끝낸다", () => {
	vi.useFakeTimers();
	present(room, events);
	const next = { ...room, seq: 2, hand: null };
	present(next, [{ type: "handStart", buttonSeat: 1, players: [] }]);
	expect(useStore.getState().room).toBe(next);
	expect(useStore.getState().winners).toEqual({});
});

it("런잇트와이스는 첫 보드 다음 둘째 보드를 펼치고, 바운티는 정산 전 스택에서 뺀다", () => {
	vi.useFakeTimers();
	const board2: Card[] = ["Kc", "3d", "4h", "5s", "6c"];
	// 투표 때문에 공개(reveal)는 앞 묶음에 있었다. A는 첫 보드, B는 둘째 보드를 이겨 200씩
	const rit: RoomState = {
		...room,
		hand: {
			...(room.hand as NonNullable<RoomState["hand"]>),
			board2,
			players: (room.hand?.players ?? []).map((p) => ({
				...p,
				stack: p.playerId === "a" ? 210 : 190,
			})),
		},
	};
	const ev: HandEvent[] = [
		{ type: "street", street: "flop", cards: board.slice(0, 3) },
		{ type: "street", street: "turn", cards: [board[3] as Card] },
		{ type: "street", street: "river", cards: [board[4] as Card] },
		{ type: "street", street: "flop", cards: board2.slice(0, 3), run: 2 },
		{ type: "street", street: "turn", cards: [board2[3] as Card], run: 2 },
		{ type: "street", street: "river", cards: [board2[4] as Card], run: 2 },
		{
			type: "showdown",
			hands: [
				{ playerId: "a", cards: ["Ah", "Ad"], category: "full-house" },
				{ playerId: "b", cards: ["Kh", "Kd"], category: "pair" },
			],
			mucked: [],
		},
		{
			type: "showdown",
			hands: [
				{ playerId: "a", cards: ["Ah", "Ad"], category: "pair" },
				{ playerId: "b", cards: ["Kh", "Kd"], category: "straight" },
			],
			mucked: [],
			run: 2,
		},
		{
			type: "potAwarded",
			amount: 200,
			winners: [{ playerId: "a", amount: 200 }],
		},
		{
			type: "potAwarded",
			amount: 200,
			winners: [{ playerId: "b", amount: 200 }],
			run: 2,
		},
		{
			type: "bounty",
			playerId: "a",
			cards: ["Ah", "Ad"],
			paid: [{ playerId: "b", amount: 10 }],
		},
	];
	present(rit, ev);
	const s = () => useStore.getState();
	expect(s().room?.hand?.players.map((p) => p.stack)).toEqual([0, 0]);
	const lengths: [number, number][] = [];
	for (let t = 0; t < 6; t++) {
		vi.advanceTimersByTime(RUNOUT_STEP_MS);
		const h = s().room?.hand;
		lengths.push([h?.board.length ?? -1, h?.board2?.length ?? -1]);
	}
	expect(lengths).toEqual([
		[3, 0],
		[4, 0],
		[5, 0],
		[5, 3],
		[5, 4],
		[5, 5],
	]);
	expect(s().madeHands).toEqual({
		a: "풀하우스 / 원페어",
		b: "원페어 / 스트레이트",
	});
	expect(s().bounty).toEqual({ playerId: "a", total: 10 });
	expect(s().winners).toEqual({ a: 100 });
});

it("sweepOf: 이전 스냅샷보다 팟에 새로 모인 칩만, 다른 핸드면 없음", () => {
	const after = room.hand;
	if (!after) throw new Error("hand");
	const before = {
		...after,
		players: after.players.map((p) => ({ ...p, bet: p.committed - 20 })),
	};
	expect(sweepOf(before, after)?.chips).toEqual([
		{ seat: 0, amount: 80 },
		{ seat: 1, amount: 280 },
	]);
	expect(sweepOf(after, after)).toBeNull();
	expect(sweepOf({ ...before, handId: "x" }, after)).toBeNull();
});
