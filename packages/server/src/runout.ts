import {
	type Card,
	equity,
	type HandEvent,
	type HandState,
	type Rng,
} from "engine";
import type { HandView } from "shared";

type Stage = NonNullable<HandView["equity"]>[number];
export interface Runout {
	/** 공개 뒤 깔린 스트리트 수(두 보드 합). 클라이언트가 3-1-1로 보여주는 단계 수 */
	steps: number;
	/** 단계별 승률. 보드가 다 깔린 단계는 결과가 나오므로 뺀다 */
	equity: Stage[] | null;
}

/** 폴드하지 않은 사람들의 승률. dead는 런잇트와이스 첫 보드에서 새로 나온 카드 */
export function stage(
	s: HandState,
	run: 1 | 2,
	board: Card[],
	rng: Rng,
	dead: Card[] = [],
): Stage {
	const live = s.players.filter((p) => !p.folded);
	const win = equity(
		live.map((p) => p.hole),
		board,
		rng,
		undefined,
		dead,
	);
	return {
		run,
		board: board.length,
		win: Object.fromEntries(live.map((p, i) => [p.id, win[i] ?? 0])),
	};
}

/**
 * 끝난 핸드의 마지막 이벤트 묶음에서 올인 런아웃을 찾는다.
 * 핸드를 끝낸 묶음에 스트리트가 있으면 베팅 없이 깔린 것(공개 뒤 런아웃)뿐이다.
 */
export function runout(
	events: HandEvent[],
	s: HandState,
	rng: Rng,
	withEquity = true,
): Runout {
	const streets = events.flatMap((e) => (e.type === "street" ? [e] : []));
	if (streets.length === 0 || !withEquity)
		return { steps: streets.length, equity: null };
	const first = streets.filter((e) => !e.run);
	const shared = s.board.length - first.reduce((n, e) => n + e.cards.length, 0);
	const result: Stage[] = [];
	let shown = shared;
	for (const e of first) {
		result.push(stage(s, 1, s.board.slice(0, shown), rng));
		shown += e.cards.length;
	}
	shown = shared;
	for (const e of streets.filter((e) => e.run === 2)) {
		const board2 = s.board2 ?? [];
		result.push(
			stage(s, 2, board2.slice(0, shown), rng, s.board.slice(shared)),
		);
		shown += e.cards.length;
	}
	return { steps: streets.length, equity: result };
}
