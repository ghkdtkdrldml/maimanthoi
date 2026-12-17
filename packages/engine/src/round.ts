import type { Card } from "./card.ts";
import { settle } from "./settle.ts";
import type { HandEvent, HandState, PlayerState, Street } from "./types.ts";

/** 칩을 내고 낸 양을 돌려준다 */
export function put(p: PlayerState, amount: number): number {
	p.stack -= amount;
	p.bet += amount;
	p.committed += amount;
	if (p.stack === 0) p.allIn = true;
	return amount;
}

const canAct = (p: PlayerState) => !p.folded && !p.allIn;

function needsAction(s: HandState, p: PlayerState): boolean {
	if (!canAct(p)) return false;
	// 혼자만 칩이 남았고 낼 것도 없으면 상대가 없으니 행동할 필요가 없다
	if (p.bet >= s.currentBet && s.players.filter(canAct).length === 1)
		return false;
	return p.actedAt === null || p.bet < s.currentBet;
}

export function nextToAct(s: HandState, from: number): number | null {
	const n = s.players.length;
	for (let k = 1; k <= n; k++) {
		const i = (from + k) % n;
		if (needsAction(s, s.players[i] as PlayerState)) return i;
	}
	return null;
}

const NEXT: Partial<Record<Street, Street>> = {
	preflop: "flop",
	flop: "turn",
	turn: "river",
};

/** 다음 스트리트 카드를 덱에서 뽑아 board에 붙인다 */
function deal(
	s: HandState,
	from: Street,
	board: Card[],
	events: HandEvent[],
	run?: 2,
): Street {
	const street = NEXT[from] as Street;
	const cards = s.deck.splice(0, street === "flop" ? 3 : 1);
	board.push(...cards);
	events.push(
		run
			? { type: "street", street, cards, run }
			: { type: "street", street, cards },
	);
	return street;
}

/** 베팅 라운드가 끝났다. 다음 스트리트로 가거나, 베팅이 불가능하면 공개 후 남은 보드를 돌린다. */
export function endRound(s: HandState, events: HandEvent[]): void {
	const live = s.players.filter((p) => !p.folded);
	if (live.length === 1) {
		settle(s, events);
		return;
	}
	for (const p of s.players) {
		p.bet = 0;
		p.actedAt = null;
	}
	s.currentBet = 0;
	s.minRaise = s.config.bigBlind;
	if (s.street === "river") {
		settle(s, events);
		return;
	}
	if (s.players.filter(canAct).length > 1) {
		s.street = deal(s, s.street, s.board, events);
		s.lastAggressor = null;
		s.toAct = nextToAct(s, s.button);
		return;
	}
	events.push({
		type: "reveal",
		hands: live.map((p) => ({ playerId: p.id, cards: [...p.hole] })),
	});
	s.toAct = null;
	if (s.config.runItTwice) s.runoutPending = true;
	else dealOut(s, events, 1);
}

/** 런잇트와이스 투표 결과로 남은 보드를 1번 또는 2번 돌리고 정산한다 */
export function runOut(
	state: HandState,
	times: 1 | 2,
): { state: HandState; events: HandEvent[] } {
	if (!state.runoutPending) throw new Error("no runout pending");
	const s = structuredClone(state);
	s.runoutPending = false;
	const events: HandEvent[] = [];
	dealOut(s, events, times);
	return { state: s, events };
}

function dealOut(s: HandState, events: HandEvent[], times: 1 | 2): void {
	const from = s.street;
	const shared = s.board.length;
	s.lastAggressor = null;
	while (s.street !== "river") s.street = deal(s, s.street, s.board, events);
	if (times === 2) {
		// 두 번째 보드는 첫 보드에 쓰인 카드를 뺀 남은 덱에서 뽑는다
		const board2 = s.board.slice(0, shared);
		for (let st = from; st !== "river"; ) st = deal(s, st, board2, events, 2);
		s.board2 = board2;
	}
	settle(s, events);
}
