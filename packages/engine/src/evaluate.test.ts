import { describe, expect, it } from "vitest";
import type { Card } from "./card.ts";
import { createDeck, seededRng, shuffle } from "./deck.ts";
import { evaluate, type HandCategory } from "./evaluate.ts";

const h = (s: string) => s.split(" ") as Card[];
const ev = (s: string) => evaluate(h(s));

describe("evaluate: 등급", () => {
	const table: [string, HandCategory][] = [
		["As Ks Qs Js Ts", "straight-flush"],
		["5d 4d 3d 2d Ad", "straight-flush"],
		["9c 9d 9h 9s 2c", "four-of-a-kind"],
		["3c 3d 3h Ks Kc", "full-house"],
		["2h 7h 9h Jh Kh", "flush"],
		["9c Td Jh Qs Kc", "straight"],
		["Ac 2d 3h 4s 5c", "straight"],
		["7c 7d 7h Ks 2c", "three-of-a-kind"],
		["7c 7d Kh Ks 2c", "two-pair"],
		["7c 7d Kh Qs 2c", "pair"],
		["7c 9d Kh Qs 2c", "high-card"],
		["Qc Kd Ah 2s 3c", "high-card"], // 랩어라운드는 스트레이트 아님
	];
	it.each(table)("%s → %s", (cards, cat) =>
		expect(ev(cards).category).toBe(cat),
	);
});

describe("evaluate: 키커와 무승부", () => {
	const stronger: [string, string][] = [
		["Ac Ad Kh 5s 3c", "Ac Ad Qh Js Tc"], // 페어 키커
		["Kc Kd 5h 5s 2c", "Qc Qd 5h 5s Ac"], // 더 높은 투페어
		["Kc Kd 5h 5s 9c", "Kc Kd 5h 5s 8c"], // 투페어 키커
		["3c 3d 3h 2s 2c", "2c 2d 2h As Ac"], // 풀하우스는 트립스 먼저
		["6c 2d 3h 4s 5c", "Ac 2d 3h 4s 5c"], // 6하이 > 휠
		["Ah Kh 9h 5h 3h", "Ah Kh 9h 5h 2h"], // 플러시 5번째 키커
		["Ac Kd Qh Js 9c", "Ac Kd Qh Ts 9c"], // 하이카드
	];
	it.each(stronger)("%s > %s", (a, b) =>
		expect(ev(a).score).toBeGreaterThan(ev(b).score),
	);

	it("무늬만 다르면 무승부", () => {
		expect(ev("Ac Kd Qh Js 9c").score).toBe(ev("As Kh Qd Jc 9s").score);
	});

	it("7장 중 최고 5장", () => {
		const v = ev("2c 3c Ah Kh Qh Jh Th");
		expect(v.category).toBe("straight-flush");
		expect(new Set(v.cards)).toEqual(new Set(h("Ah Kh Qh Jh Th")));
	});

	it("보드 플레이는 무승부", () => {
		const board = "Ac Kc Qc Jc Tc";
		expect(ev(`${board} 2d 3d`).score).toBe(ev(`${board} 4h 5h`).score);
	});

	it("잘못된 입력", () => {
		expect(() => ev("Ac Kc Qc Jc")).toThrow();
		expect(() => ev("Ac Ac Qc Jc Tc")).toThrow();
	});
});

describe("evaluate: 전수 검증", () => {
	it("5장 2,598,960개 조합의 등급 분포와 7462개 동치류", () => {
		const deck = createDeck();
		const counts: Record<string, number> = {};
		const scores = new Set<number>();
		const five: Card[] = [];
		for (let a = 0; a < 52; a++)
			for (let b = a + 1; b < 52; b++)
				for (let c = b + 1; c < 52; c++)
					for (let d = c + 1; d < 52; d++)
						for (let e = d + 1; e < 52; e++) {
							five[0] = deck[a] as Card;
							five[1] = deck[b] as Card;
							five[2] = deck[c] as Card;
							five[3] = deck[d] as Card;
							five[4] = deck[e] as Card;
							const v = evaluate(five);
							counts[v.category] = (counts[v.category] ?? 0) + 1;
							scores.add(v.score);
						}
		expect(counts).toEqual({
			"straight-flush": 40,
			"four-of-a-kind": 624,
			"full-house": 3744,
			flush: 5108,
			straight: 10200,
			"three-of-a-kind": 54912,
			"two-pair": 123552,
			pair: 1098240,
			"high-card": 1302540,
		});
		expect(scores.size).toBe(7462);
	}, 60_000);
});

describe("deck", () => {
	it("52장, 중복 없음", () => {
		expect(new Set(createDeck()).size).toBe(52);
	});
	it("셔플은 입력을 바꾸지 않고 같은 시드면 같은 결과", () => {
		const deck = createDeck();
		const a = shuffle(deck, seededRng(42));
		expect(deck).toEqual(createDeck());
		expect(a).toEqual(shuffle(deck, seededRng(42)));
		expect(a).not.toEqual(deck);
		expect(new Set(a).size).toBe(52);
	});
});
