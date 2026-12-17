import { expect, it } from "vitest";
import type { Card } from "./card.ts";
import { seededRng } from "./deck.ts";
import { equity } from "./equity.ts";

it("AA 대 KK 프리플랍은 약 82%", () => {
	const [aa, kk] = equity(
		[
			["As", "Ah"],
			["Ks", "Kh"],
		],
		[],
		seededRng(1),
	);
	expect(aa).toBeGreaterThan(0.79);
	expect(aa).toBeLessThan(0.85);
	expect((aa as number) + (kk as number)).toBeCloseTo(1, 9);
});

it("턴에서는 남은 카드를 전부 세어 정확히 계산", () => {
	// KK가 셋. AA는 남은 44장 중 A 2장으로만 이긴다
	const [aa, kk] = equity(
		[
			["As", "Ah"],
			["Ks", "Kh"],
		],
		["2c", "7d", "9h", "Kd"],
		seededRng(1),
	);
	expect(aa).toBeCloseTo(2 / 44, 9);
	expect(kk).toBeCloseTo(42 / 44, 9);
});

it("비기면 나눠 갖는다", () => {
	// 보드가 로열 플러시라 모두 같은 패
	expect(
		equity(
			[
				["2c", "3d"],
				["4c", "5d"],
			],
			["As", "Ks", "Qs", "Js", "Ts"],
			seededRng(1),
		),
	).toEqual([0.5, 0.5]);
});

it("죽은 카드(런잇트와이스 첫 보드)는 덱에서 뺀다", () => {
	const hands: Card[][] = [
		["As", "Ah"],
		["Ks", "Kh"],
	];
	const board: Card[] = ["2c", "7d", "9h", "3s"];
	expect(equity(hands, board, seededRng(1))[1]).toBeCloseTo(2 / 44);
	expect(equity(hands, board, seededRng(1), 0, ["Kd"])[1]).toBeCloseTo(1 / 43);
});
