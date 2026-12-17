import { describe, expect, it } from "vitest";
import type { Card } from "./card.ts";
import { createDeck, seededRng, shuffle } from "./deck.ts";
import { evaluate } from "./evaluate.ts";
import type { HandEvent, HandState, PlayerState } from "./hand.ts";
import { buildPots, settle } from "./settle.ts";

interface Spec {
	committed: number;
	hole: Card[];
	folded?: boolean;
	/** 기본 true(사이드팟 시나리오). 먹 규칙은 올인이 없을 때만 */
	allIn?: boolean;
}
/** settle 직전 상태: 스택 0에서 시작해 받은 칩만 남는다 */
function makeState(
	specs: Spec[],
	board: Card[],
	button = 0,
	lastAggressor: number | null = null,
): HandState {
	const players: PlayerState[] = specs.map((p, i) => ({
		id: `p${i}`,
		seat: i,
		stack: 0,
		bet: 0,
		committed: p.committed,
		folded: p.folded ?? false,
		allIn: p.allIn ?? true,
		actedAt: null,
		hole: p.hole,
	}));
	return {
		config: { smallBlind: 1, bigBlind: 2, buttonSeat: button },
		street: "river",
		players,
		board,
		board2: null,
		deck: [],
		button,
		toAct: null,
		currentBet: 0,
		minRaise: 2,
		lastAggressor,
		runoutPending: false,
	};
}
function run(s: HandState) {
	const events: HandEvent[] = [];
	settle(s, events);
	return { won: s.players.map((p) => p.stack), events };
}

const board: Card[] = ["2c", "7d", "9h", "Js", "3s"];

describe("사이드팟 시나리오", () => {
	it("스택이 다른 3인 올인: 메인팟, 사이드팟, 초과분 반환", () => {
		const s = makeState(
			[
				{ committed: 50, hole: ["As", "Ah"] },
				{ committed: 100, hole: ["Ks", "Kh"] },
				{ committed: 200, hole: ["Qc", "Qd"] },
			],
			board,
		);
		expect(buildPots(s.players).map((p) => p.amount)).toEqual([150, 100, 100]);
		expect(run(s).won).toEqual([150, 100, 100]);
	});

	it("폴드한 사람의 칩은 팟에 남지만 받을 자격은 없다", () => {
		const s = makeState(
			[
				{ committed: 50, hole: ["As", "Ah"] },
				{ committed: 100, hole: ["Ks", "Kh"] },
				{ committed: 80, hole: ["Qc", "Qd"], folded: true },
			],
			board,
		);
		const pots = buildPots(s.players);
		expect(pots.map((p) => [p.amount, p.eligible.map((q) => q.id)])).toEqual([
			[150, ["p0", "p1"]],
			[80, ["p1"]],
		]);
		expect(run(s).won).toEqual([150, 80, 0]);
	});

	it("짧은 스택이 지면 사이드팟과 메인팟 모두 큰 스택 승자에게", () => {
		const s = makeState(
			[
				{ committed: 30, hole: ["Qc", "Qd"] },
				{ committed: 100, hole: ["As", "Ah"] },
				{ committed: 100, hole: ["Ks", "Kh"] },
			],
			board,
		);
		expect(run(s).won).toEqual([0, 230, 0]);
	});

	it("메인팟은 나누고 사이드팟은 혼자 가져간다", () => {
		// p0와 p2는 같은 A-K 하이, p1은 Q 하이로 진다
		const s = makeState(
			[
				{ committed: 40, hole: ["Ac", "Kd"] },
				{ committed: 100, hole: ["Qc", "4d"] },
				{ committed: 100, hole: ["Ad", "Kc"] },
			],
			board,
		);
		// 메인 120 → 60/60, 사이드 120(p1, p2) → p2
		expect(run(s).won).toEqual([60, 0, 180]);
	});
});

describe("동점 분배", () => {
	const tie: Spec[] = [
		{ committed: 11, hole: ["Tc", "3d"] },
		{ committed: 11, hole: ["9c", "8c"] },
		{ committed: 11, hole: ["Td", "4c"] },
	];
	const broadway: Card[] = ["As", "Ks", "Qd", "Jh", "2c"];

	it("남는 칩은 버튼 다음 좌석에 가까운 승자에게", () => {
		// 버튼 p0 → 순서 p1, p2, p0. 33칩을 p0, p2가 나눠 p2가 1칩 더
		expect(run(makeState(tie, broadway, 0)).won).toEqual([16, 0, 17]);
		// 버튼 p2 → 순서 p0, p1, p2. p0가 1칩 더
		expect(run(makeState(tie, broadway, 2)).won).toEqual([17, 0, 16]);
	});

	it("보드 플레이 3명 동점: 초과분 반환, 남는 칩은 순서대로 1개씩", () => {
		const s = makeState(
			[
				{ committed: 11, hole: ["3c", "4d"] },
				{ committed: 11, hole: ["5c", "6d"] },
				{ committed: 12, hole: ["8c", "4h"] },
			],
			["As", "Ks", "Qd", "Jh", "Th"],
		);
		// 메인 33은 11씩, p2의 초과 1칩은 반환
		expect(run(s).won).toEqual([11, 11, 12]);
		const t = makeState(
			[
				{ committed: 12, hole: ["3c", "4d"] },
				{ committed: 12, hole: ["5c", "6d"] },
				{ committed: 12, hole: ["8c", "4h"] },
				{ committed: 2, hole: ["2c", "2d"], folded: true },
			],
			["As", "Ks", "Qd", "Jh", "Th"],
			1,
		);
		// 38 = 12*3 + 2, 버튼 p1 → p2, p3(폴드), p0 순 → p2, p0가 1칩씩
		expect(run(t).won).toEqual([13, 12, 13, 0]);
	});
});

it("프로퍼티: 랜덤 투입·폴드·패 1000개에서 분배 규칙이 지켜진다", () => {
	const rng = seededRng(33);
	for (let t = 0; t < 1000; t++) {
		const n = 2 + rng.int(8);
		const deck = shuffle(createDeck(), rng);
		// 범위를 좁혀 같은 투입량과 동점이 자주 나오게 한다
		const specs: Spec[] = Array.from({ length: n }, (_, i) => ({
			committed: 1 + rng.int(rng.int(2) ? 5 : 200),
			hole: deck.slice(i * 2, i * 2 + 2),
			folded: rng.int(3) === 0,
		}));
		if (specs.every((p) => p.folded)) (specs[0] as Spec).folded = false;
		const s = makeState(specs, deck.slice(40, 45), rng.int(n));
		const { won, events } = run(s);
		const total = specs.reduce((a, p) => a + p.committed, 0);

		expect(won.reduce((a, b) => a + b, 0)).toBe(total);
		const awarded = events.filter((e) => e.type === "potAwarded");
		expect(awarded.reduce((a, e) => a + e.amount, 0)).toBe(total);
		for (const [i, p] of specs.entries()) {
			expect(Number.isInteger(won[i])).toBe(true);
			if (p.folded) expect(won[i]).toBe(0);
			// 생존자 중 최다 투입자가 아니면 자기가 맞춘 만큼보다 더 받을 수 없다
			const isTop = specs.every((q) => q.folded || q.committed <= p.committed);
			if (!p.folded && !isTop)
				expect(won[i]).toBeLessThanOrEqual(
					specs.reduce((a, q) => a + Math.min(q.committed, p.committed), 0),
				);
		}
		// 단독 최고 패는 자기가 맞춘 만큼을 정확히 가져간다
		const live = s.players.filter((p) => !p.folded);
		const scores = live.map((p) => evaluate([...p.hole, ...s.board]).score);
		const best = Math.max(...scores);
		if (live.length > 1 && scores.filter((x) => x === best).length === 1) {
			const w = s.players.indexOf(live[scores.indexOf(best)] as PlayerState);
			const c = specs[w]?.committed ?? 0;
			const isTop = live.every((p) => p.committed <= c);
			const expected = isTop
				? total
				: specs.reduce((a, q) => a + Math.min(q.committed, c), 0);
			expect(won[w]).toBe(expected);
		}
	}
});

describe("쇼다운 공개 순서와 먹", () => {
	const showdown = (s: HandState) => {
		const e = run(s).events.find((x) => x.type === "showdown");
		if (e?.type !== "showdown") throw new Error("no showdown");
		return { shown: e.hands.map((h) => h.playerId), mucked: e.mucked };
	};
	const spec = (hole: Card[]): Spec => ({ committed: 100, hole, allIn: false });

	it("레이즈한 A가 먼저 공개, A보다 약한 B는 먹, 더 센 C는 공개", () => {
		const s = makeState(
			[spec(["Ks", "Kh"]), spec(["Qc", "Qd"]), spec(["As", "Ah"])],
			board,
			2,
			0,
		);
		expect(showdown(s)).toEqual({ shown: ["p0", "p2"], mucked: ["p1"] });
	});

	it("리버 베팅이 없으면 버튼 다음 사람부터, 비기면 공개", () => {
		// 버튼 p0 → p1부터. p1(Q) 공개, p2(Q, 같은 패) 공개, p0(K) 공개
		const s = makeState(
			[spec(["Ks", "Kh"]), spec(["Qc", "Qd"]), spec(["Qh", "Qs"])],
			board,
			0,
		);
		expect(showdown(s)).toEqual({ shown: ["p1", "p2", "p0"], mucked: [] });
		// 버튼 p2 → p0(K) 공개, p1·... 약하면 먹
		const t = makeState(
			[spec(["Ks", "Kh"]), spec(["Qc", "Qd"]), spec(["8c", "8d"])],
			board,
			2,
		);
		expect(showdown(t)).toEqual({ shown: ["p0"], mucked: ["p1", "p2"] });
	});

	it("올인한 사람이 있으면 모두 공개", () => {
		const s = makeState(
			[
				{ committed: 50, hole: ["Ks", "Kh"] },
				{ committed: 100, hole: ["Qc", "Qd"] },
				{ committed: 100, hole: ["As", "Ah"] },
			],
			board,
			0,
			2,
		);
		expect(showdown(s)).toEqual({ shown: ["p2", "p0", "p1"], mucked: [] });
	});
});
