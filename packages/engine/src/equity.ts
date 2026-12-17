import type { Card } from "./card.ts";
import { createDeck, type Rng } from "./deck.ts";
import { evaluate } from "./evaluate.ts";

/** 남은 보드가 이 장수 이하면 전부 센다(플랍 이후). 그 이상은 표본 */
const EXACT_MAX_MISSING = 2;

/**
 * 공개된 홀카드들의 승률(비기면 나눠서). 합은 1.
 * 덱은 공개된 카드(홀·보드)만 뺀다. 폴드한 카드는 아무도 모르므로 덱에 남긴다.
 */
export function equity(
	hands: Card[][],
	board: Card[],
	rng: Rng,
	samples = 3_000,
	/** 쓰였지만 홀·보드가 아닌 카드(런잇트와이스 첫 보드) */
	dead: Card[] = [],
): number[] {
	const used = new Set<Card>([...hands.flat(), ...board, ...dead]);
	const deck = createDeck().filter((c) => !used.has(c));
	const missing = 5 - board.length;
	const wins = hands.map(() => 0);
	let total = 0;
	const score = (extra: Card[]) => {
		const full = [...board, ...extra];
		const scores = hands.map((h) => evaluate([...h, ...full]).score);
		const best = Math.max(...scores);
		const winners = scores.filter((v) => v === best).length;
		scores.forEach((v, i) => {
			if (v === best) wins[i] = (wins[i] as number) + 1 / winners;
		});
		total++;
	};

	if (missing <= EXACT_MAX_MISSING) {
		const pick = (from: number, extra: Card[]) => {
			if (extra.length === missing) return score(extra);
			for (let i = from; i < deck.length; i++)
				pick(i + 1, [...extra, deck[i] as Card]);
		};
		pick(0, []);
	} else {
		// shortcut: 표본 3천 개(오차 약 ±1.5%p, 2인 약 200ms 동안 서버를 막음). evaluate를 룩업 테이블로 바꾸면 늘리거나 전수 계산
		for (let k = 0; k < samples; k++) {
			// 앞쪽 missing장만 섞는 부분 Fisher-Yates
			const d = deck.slice();
			for (let i = 0; i < missing; i++) {
				const j = i + rng.int(d.length - i);
				[d[i], d[j]] = [d[j] as Card, d[i] as Card];
			}
			score(d.slice(0, missing));
		}
	}
	return wins.map((w) => w / total);
}
