import { type Card, RANKS, SUITS } from "./card.ts";

/** 서버는 crypto.randomInt, 테스트는 seededRng를 넣는다. */
export interface Rng {
	/** 0 이상 max 미만의 정수 */
	int(max: number): number;
}

export function createDeck(): Card[] {
	const deck: Card[] = [];
	for (const s of SUITS) for (const r of RANKS) deck.push(`${r}${s}` as Card);
	return deck;
}

/** Fisher-Yates. 입력 배열은 바꾸지 않는다. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
	const out = items.slice();
	for (let i = out.length - 1; i > 0; i--) {
		const j = rng.int(i + 1);
		[out[i], out[j]] = [out[j] as T, out[i] as T];
	}
	return out;
}

/** 테스트와 리플레이용 결정적 RNG (mulberry32) */
export function seededRng(seed: number): Rng {
	let a = seed >>> 0;
	return {
		int(max) {
			a = (a + 0x6d2b79f5) >>> 0;
			let t = a;
			t = Math.imul(t ^ (t >>> 15), t | 1);
			t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
			return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * max);
		},
	};
}
