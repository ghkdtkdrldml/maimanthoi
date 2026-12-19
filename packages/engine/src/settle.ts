import type { Card } from "./card.ts";
import { evaluate, type HandCategory } from "./evaluate.ts";
import type { HandEvent, HandState, PlayerState } from "./types.ts";

export interface Pot {
	amount: number;
	eligible: PlayerState[];
}

/** 폴드하지 않은 플레이어의 투입량을 작은 값부터 층으로 나눈다. 폴드한 사람의 칩은 팟에 남는다. */
export function buildPots(players: PlayerState[]): Pot[] {
	const live = players.filter((p) => !p.folded);
	const levels = [...new Set(live.map((p) => p.committed))].sort(
		(a, b) => a - b,
	);
	const pots: Pot[] = [];
	let prev = 0;
	for (const [k, level] of levels.entries()) {
		// 맨 위 층은 폴드한 사람이 더 낸 칩까지 흡수한다
		const top = k === levels.length - 1 ? Number.POSITIVE_INFINITY : level;
		let amount = 0;
		for (const p of players)
			amount += Math.min(p.committed, top) - Math.min(p.committed, prev);
		if (amount > 0)
			pots.push({ amount, eligible: live.filter((p) => p.committed >= level) });
		prev = level;
	}
	return pots;
}

/** 화면용 팟 금액: 지난 스트리트까지 모인 칩만 층으로 나눈다. 혼자 남은 층(돌려받을 칩)은 뺀다 */
export function tablePots(players: PlayerState[]): number[] {
	return buildPots(
		players.map((p) => ({ ...p, committed: p.committed - p.bet })),
	)
		.filter((p) => p.eligible.length > 1)
		.map((p) => p.amount);
}

/** 쇼다운(필요하면), 팟 분배, 7-2 바운티. 상태를 직접 바꾼다(applyAction이 복사한 상태에만 호출). */
export function settle(s: HandState, events: HandEvent[]): void {
	s.toAct = null;
	s.street = "complete";
	const live = s.players.filter((p) => !p.folded);
	const boards = s.board2 ? [s.board, s.board2] : [s.board];
	const scores = boards.map((board, r) =>
		live.length > 1
			? showdown(s, board, events, r)
			: new Map<PlayerState, number>(),
	);
	// 남는 칩은 버튼 다음 좌석에 가까운 승자부터
	const n = s.players.length;
	const order = (p: PlayerState) =>
		(s.players.indexOf(p) - s.button - 1 + n) % n;
	const mainWinners = new Set<PlayerState>();
	for (const [k, pot] of buildPots(s.players).entries()) {
		// 런잇트와이스는 팟을 반씩, 홀수 칩은 첫 보드로. 후보가 혼자인 층(초과분 반환)은 나누지 않는다
		const runs = pot.eligible.length > 1 ? scores : scores.slice(0, 1);
		for (const [r, score] of runs.entries()) {
			const amount =
				r === 0
					? Math.ceil(pot.amount / runs.length)
					: Math.floor(pot.amount / 2);
			const best = Math.max(...pot.eligible.map((p) => score.get(p) ?? 0));
			const winners = pot.eligible
				.filter((p) => (score.get(p) ?? 0) === best)
				.sort((a, b) => order(a) - order(b));
			if (k === 0) for (const w of winners) mainWinners.add(w);
			const share = Math.floor(amount / winners.length);
			let odd = amount % winners.length;
			const paid = winners.map((p) => {
				const got = share + (odd-- > 0 ? 1 : 0);
				p.stack += got;
				return { playerId: p.id, amount: got };
			});
			events.push({
				type: "potAwarded",
				amount,
				winners: paid,
				...(r === 1 && { run: 2 as const }),
			});
		}
	}
	const [winner] = mainWinners;
	if (mainWinners.size === 1 && winner) bounty(s, winner, events);
	for (const p of s.players) p.bet = 0;
	events.push({
		type: "handEnd",
		stacks: Object.fromEntries(s.players.map((p) => [p.id, p.stack])),
	});
}

/** 보드 하나의 쇼다운 이벤트를 남기고 점수를 돌려준다 */
function showdown(
	s: HandState,
	board: Card[],
	events: HandEvent[],
	run: number,
): Map<PlayerState, number> {
	const live = s.players.filter((p) => !p.folded);
	const n = s.players.length;
	const score = new Map<PlayerState, number>();
	const category = new Map<PlayerState, HandCategory>();
	for (const p of live) {
		const v = evaluate([...p.hole, ...board]);
		score.set(p, v.score);
		category.set(p, v.category);
	}
	// 공개 순서: 마지막 스트리트의 마지막 공격자, 없으면 버튼 다음부터 시계 방향
	const first = s.lastAggressor ?? (s.button + 1) % n;
	const ordered = live.toSorted(
		(a, b) =>
			((s.players.indexOf(a) - first + n) % n) -
			((s.players.indexOf(b) - first + n) % n),
	);
	// 올인이 있으면 모두 공개(TDA). 없으면 팟이 하나뿐이라 지금까지 공개된 최고 패와만 비교하면 된다
	const tabled = live.some((p) => p.allIn);
	let best = -1;
	const hands: { playerId: string; cards: Card[]; category: HandCategory }[] =
		[];
	const mucked: string[] = [];
	for (const p of ordered) {
		const v = score.get(p) as number;
		if (tabled || v >= best) {
			best = Math.max(best, v);
			hands.push({
				playerId: p.id,
				cards: [...p.hole],
				category: category.get(p) as HandCategory,
			});
		} else mucked.push(p.id);
	}
	events.push({
		type: "showdown",
		hands,
		mucked,
		...(run === 1 && { run: 2 as const }),
	});
	return score;
}

/** 메인팟을 혼자 이긴 사람이 7-2 오프수트면 카드를 받은 다른 모두가 스택 한도 안에서 낸다 */
function bounty(s: HandState, winner: PlayerState, events: HandEvent[]): void {
	const amount = s.config.bounty ?? 0;
	const [a, b] = winner.hole.map((c) => c[0]).sort();
	const offsuit = winner.hole[0]?.[1] !== winner.hole[1]?.[1];
	if (amount <= 0 || a !== "2" || b !== "7" || !offsuit) return;
	const paid = s.players
		.filter((p) => p !== winner && p.stack > 0)
		.map((p) => {
			const got = Math.min(amount, p.stack);
			p.stack -= got;
			winner.stack += got;
			return { playerId: p.id, amount: got };
		});
	events.push({
		type: "bounty",
		playerId: winner.id,
		cards: [...winner.hole],
		paid,
	});
}
