import { seededRng } from "engine";
import { expect, it } from "vitest";
import { settle } from "./settlement.ts";

/** 전수 탐색: 한 사람의 잔액을 반대 부호인 다른 사람에게 몰아주는 모든 순서 중 최소 */
function bruteMin(v: number[], start = 0): number {
	while (start < v.length && v[start] === 0) start++;
	if (start === v.length) return 0;
	let best = Number.POSITIVE_INFINITY;
	for (let j = start + 1; j < v.length; j++) {
		const a = v[start] as number;
		const b = v[j] as number;
		if (a * b >= 0) continue;
		v[j] = b + a;
		best = Math.min(best, 1 + bruteMin(v, start + 1));
		v[j] = b;
	}
	return best;
}

function randomBalances(rng: { int(n: number): number }, n: number) {
	const v = Array.from({ length: n }, () => (rng.int(9) - 4) * 50);
	v.push(-v.reduce((a, b) => a + b, 0));
	return Object.fromEntries(v.map((x, i) => [`p${i}`, x]));
}

it("무작위 8명 이하: 모두 0이 되고 송금 횟수가 전수 탐색과 같다", () => {
	const rng = seededRng(8);
	for (let t = 0; t < 400; t++) {
		const balances = randomBalances(rng, 1 + rng.int(7));
		const { transfers, optimal } = settle(balances);
		expect(optimal).toBe(true);
		const left = { ...balances };
		for (const { from, to, amount } of transfers) {
			expect(amount).toBeGreaterThan(0);
			expect(Number.isInteger(amount)).toBe(true);
			left[from] = (left[from] as number) + amount;
			left[to] = (left[to] as number) - amount;
		}
		expect(Object.values(left).every((x) => x === 0)).toBe(true);
		expect(transfers.length).toBe(bruteMin(Object.values(balances)));
	}
});

it("0인 사람은 빠지고 합이 0이 아니면 거부한다", () => {
	const { transfers } = settle({ a: 0, b: -100, c: 100 });
	expect(transfers).toEqual([{ from: "b", to: "c", amount: 100 }]);
	expect(() => settle({ a: 1 })).toThrow();
});

it("21명이면 짝짓기로 떨어지고 그래도 모두 0이 된다", () => {
	const balances: Record<string, number> = { last: -210 * 10 };
	for (let i = 0; i < 20; i++) balances[`p${i}`] = (i + 1) * 10;
	const { transfers, optimal } = settle(balances);
	expect(optimal).toBe(false);
	const net = transfers.reduce((a, t) => a + t.amount, 0);
	expect(net).toBe(
		Object.values(balances)
			.filter((x) => x > 0)
			.reduce((a, b) => a + b, 0),
	);
});
