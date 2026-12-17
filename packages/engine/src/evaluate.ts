import { type Card, rankValue, suitOf } from "./card.ts";

export const HAND_CATEGORIES = [
	"high-card",
	"pair",
	"two-pair",
	"three-of-a-kind",
	"straight",
	"flush",
	"full-house",
	"four-of-a-kind",
	"straight-flush",
] as const;
export type HandCategory = (typeof HAND_CATEGORIES)[number];

export interface HandValue {
	category: HandCategory;
	/** 클수록 강하다. 같으면 무승부. */
	score: number;
	/** 최고의 5장 */
	cards: Card[];
}

/** 정확히 5장의 점수: 등급 * 15^5 + 타이브레이크 랭크 5자리(15진수) */
function score5(cards: Card[]): number {
	const ranks = cards.map(rankValue).sort((a, b) => b - a);
	const counts = new Map<number, number>();
	for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
	// (장수 내림차순, 랭크 내림차순)으로 펼치면 모든 등급의 키커 순서가 된다
	let order = ranks
		.slice()
		.sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || b - a);
	const shape = [...counts.values()].sort((a, b) => b - a).join("");

	const flush = cards.every((c) => suitOf(c) === suitOf(cards[0] as Card));
	let straight = false;
	if (counts.size === 5) {
		if ((ranks[0] as number) - (ranks[4] as number) === 4) straight = true;
		else if (ranks.join() === "14,5,4,3,2") {
			straight = true;
			order = [5, 4, 3, 2, 1]; // 휠: A는 1로 친다
		}
	}

	let cat: number;
	if (straight && flush) cat = 8;
	else if (shape === "41") cat = 7;
	else if (shape === "32") cat = 6;
	else if (flush) cat = 5;
	else if (straight) cat = 4;
	else if (shape === "311") cat = 3;
	else if (shape === "221") cat = 2;
	else if (shape === "2111") cat = 1;
	else cat = 0;

	return order.reduce((acc, r) => acc * 15 + r, cat);
}

/** 5~7장 중 최고의 5장을 고른다(모든 5장 조합 비교). */
export function evaluate(cards: readonly Card[]): HandValue {
	if (cards.length < 5 || cards.length > 7)
		throw new Error(`5~7장이 필요함: ${cards.length}`);
	if (new Set(cards).size !== cards.length) throw new Error("중복 카드");
	let best: HandValue | undefined;
	for (const five of combos5(cards)) {
		const score = score5(five);
		if (!best || score > best.score)
			best = { category: categoryOf(score), score, cards: five };
	}
	return best as HandValue;
}

function* combos5(
	cards: readonly Card[],
	start = 0,
	picked: Card[] = [],
): Generator<Card[]> {
	if (picked.length === 5) {
		yield picked.slice();
		return;
	}
	for (let i = start; i <= cards.length - (5 - picked.length); i++) {
		picked.push(cards[i] as Card);
		yield* combos5(cards, i + 1, picked);
		picked.pop();
	}
}

export function categoryOf(score: number): HandCategory {
	return HAND_CATEGORIES[Math.floor(score / 15 ** 5)] as HandCategory;
}

/** a가 강하면 양수, 약하면 음수, 같으면 0 */
export function compareHands(a: HandValue, b: HandValue): number {
	return a.score - b.score;
}
