import { createDeck, type Rng, shuffle } from "./deck.ts";
import { endRound, nextToAct, put } from "./round.ts";
import type {
	Action,
	ActionType,
	HandConfig,
	HandEvent,
	HandState,
	LegalActions,
	PlayerState,
	SeatInput,
} from "./types.ts";

export { runOut } from "./round.ts";
export type * from "./types.ts";

const posInt = (n: number) => Number.isInteger(n) && n > 0;

export function createHand(
	config: HandConfig,
	seats: SeatInput[],
	rng: Rng,
): { state: HandState; events: HandEvent[] } {
	const { smallBlind, bigBlind, buttonSeat } = config;
	if (!posInt(smallBlind) || !posInt(bigBlind) || bigBlind < smallBlind)
		throw new Error("invalid blinds");
	if (seats.length < 2 || seats.length > 10)
		throw new Error("need 2-10 players");
	if (!seats.every((s) => posInt(s.stack))) throw new Error("invalid stack");
	if (new Set(seats.map((s) => s.seat)).size !== seats.length)
		throw new Error("duplicate seat");
	if (new Set(seats.map((s) => s.playerId)).size !== seats.length)
		throw new Error("duplicate player");
	const players: PlayerState[] = [...seats]
		.sort((a, b) => a.seat - b.seat)
		.map((s) => ({
			id: s.playerId,
			seat: s.seat,
			stack: s.stack,
			bet: 0,
			committed: 0,
			folded: false,
			allIn: false,
			actedAt: null,
			hole: [],
		}));
	const button = players.findIndex((p) => p.seat === buttonSeat);
	if (button < 0) throw new Error("button seat is empty");
	const n = players.length;
	const sb = n === 2 ? button : (button + 1) % n;
	const bb = (sb + 1) % n;
	const state: HandState = {
		config: { ...config },
		street: "preflop",
		players,
		board: [],
		board2: null,
		deck: shuffle(createDeck(), rng),
		button,
		toAct: null,
		currentBet: bigBlind,
		minRaise: bigBlind,
		lastAggressor: null,
		runoutPending: false,
	};
	const events: HandEvent[] = [
		{ type: "handStart", buttonSeat, players: seats.map((s) => ({ ...s })) },
	];
	for (const [i, blind, amount] of [
		[sb, "sb", smallBlind] as const,
		[bb, "bb", bigBlind] as const,
		...seats
			.filter((s) => s.postBB)
			.map((s) => players.findIndex((p) => p.id === s.playerId))
			.filter((i) => i !== sb && i !== bb)
			.map((i) => [i, "bb", bigBlind] as const),
	]) {
		const p = players[i] as PlayerState;
		events.push({
			type: "postBlind",
			playerId: p.id,
			blind,
			amount: put(p, Math.min(amount, p.stack)),
		});
	}
	for (let k = 0; k < 2 * n; k++)
		(players[(sb + k) % n] as PlayerState).hole.push(
			...state.deck.splice(0, 1),
		);
	for (const p of players)
		events.push({ type: "dealHole", playerId: p.id, cards: [...p.hole] });
	state.toAct = nextToAct(state, bb);
	if (state.toAct === null) endRound(state, events);
	return { state, events };
}

export function getLegalActions(
	state: HandState,
	playerId: string,
): LegalActions {
	const p = state.toAct === null ? undefined : state.players[state.toAct];
	if (!p || p.id !== playerId)
		return { actions: [], callAmount: 0, minRaiseTo: 0, maxRaiseTo: 0 };
	const toCall = Math.max(0, state.currentBet - p.bet);
	const max = p.bet + p.stack;
	const minRaiseTo = state.currentBet + state.minRaise;
	const actions: ActionType[] = ["fold"];
	if (toCall === 0) actions.push("check");
	else if (p.stack > toCall) actions.push("call");
	// 이미 행동한 사람은 그 뒤 오른 금액(불완전 올인 누적)이 정식 레이즈 크기 이상일 때만 다시 레이즈할 수 있다
	const reopened =
		p.actedAt === null || state.currentBet - p.actedAt >= state.minRaise;
	if (reopened && max >= minRaiseTo)
		actions.push(state.currentBet === 0 ? "bet" : "raise");
	if (reopened || p.stack <= toCall) actions.push("allIn");
	return {
		actions,
		callAmount: Math.min(toCall, p.stack),
		minRaiseTo: Math.min(minRaiseTo, max),
		maxRaiseTo: max,
	};
}

export function applyAction(
	state: HandState,
	playerId: string,
	action: Action,
): { state: HandState; events: HandEvent[] } {
	const legal = getLegalActions(state, playerId);
	if (!legal.actions.includes(action.type))
		throw new Error(`illegal action: ${action.type}`);
	const s = structuredClone(state);
	const i = s.toAct as number;
	const p = s.players[i] as PlayerState;
	let to = p.bet;
	if (action.type === "fold") p.folded = true;
	else if (action.type === "call") to = s.currentBet;
	else if (action.type === "allIn") to = p.bet + p.stack;
	else if (action.type === "bet" || action.type === "raise") {
		to = action.amount;
		if (!Number.isInteger(to) || to < legal.minRaiseTo || to > legal.maxRaiseTo)
			throw new Error("invalid amount");
	}
	put(p, to - p.bet);
	if (to > s.currentBet) {
		s.minRaise = Math.max(s.minRaise, to - s.currentBet);
		s.currentBet = to;
		s.lastAggressor = i;
	}
	p.actedAt = s.currentBet;
	const events: HandEvent[] = [
		{
			type: "action",
			playerId,
			action: action.type,
			to: p.bet,
			allIn: p.allIn,
		},
	];
	s.toAct =
		s.players.filter((o) => !o.folded).length === 1 ? null : nextToAct(s, i);
	if (s.toAct === null) endRound(s, events);
	return { state: s, events };
}
