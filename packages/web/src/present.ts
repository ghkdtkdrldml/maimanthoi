import type { HandCategory, HandEvent } from "engine";
import { type HandView, type RoomState, RUNOUT_STEP_MS } from "shared";
import { boardWins } from "./result.ts";
import { useStore } from "./store.ts";

type Store = ReturnType<typeof useStore.getState>;

export const CATEGORY: Record<HandCategory, string> = {
	"high-card": "하이카드",
	pair: "원페어",
	"two-pair": "투페어",
	"three-of-a-kind": "트리플",
	straight: "스트레이트",
	flush: "플러시",
	"full-house": "풀하우스",
	"four-of-a-kind": "포카드",
	"straight-flush": "스트레이트 플러시",
};

export const ACTION: Record<string, string> = {
	fold: "폴드",
	check: "체크",
	call: "콜",
	bet: "벳",
	raise: "레이즈",
	allIn: "올인",
};

let sweeps = 0;
let timers: ReturnType<typeof setTimeout>[] = [];
let finish: (() => void) | null = null;

/**
 * 한 번의 브로드캐스트(이벤트들 + 스냅샷)를 화면에 반영한다.
 * 올인 런아웃이면 보드를 가렸다가 스트리트별로(3-1-1) 펼치고, 칩과 승자는 마지막에 보여준다.
 */
export function present(room: RoomState, events: HandEvent[]): void {
	// 진행 중이던 연출은 끝난 상태로 바로 맞추고 새 스냅샷을 그린다
	for (const t of timers) clearTimeout(t);
	timers = [];
	finish?.();
	finish = null;

	const set = useStore.setState;
	const prev = useStore.getState();
	const actions = { ...prev.lastActions };
	let { winners, boardResults, madeHands, bounty } = prev;
	/** 보드별 패 이름 */
	const names: Record<string, string>[] = [{}, {}];
	const won = new Map<string, number>();
	/** 정산으로 바뀐 스택(팟 + 바운티). 런아웃 중엔 이만큼 빼서 정산 전 스택을 보여준다 */
	const delta = new Map<string, number>();
	const add = (m: Map<string, number>, id: string, n: number) =>
		m.set(id, (m.get(id) ?? 0) + n);
	for (const e of events) {
		if (e.type === "handStart") {
			for (const k in actions) delete actions[k];
			winners = {};
			boardResults = [];
			madeHands = {};
			bounty = null;
		}
		if (e.type === "street") for (const k in actions) delete actions[k];
		if (e.type === "action")
			actions[e.playerId] =
				e.action === "bet" || e.action === "raise"
					? `${ACTION[e.action]} ${e.to}`
					: (ACTION[e.action] ?? e.action);
		if (e.type === "potAwarded")
			for (const w of e.winners) {
				add(won, w.playerId, w.amount);
				add(delta, w.playerId, w.amount);
			}
		if (e.type === "showdown") {
			const shown: Record<string, string> = Object.fromEntries([
				...e.hands.map((h) => [h.playerId, CATEGORY[h.category]]),
				...e.mucked.map((id) => [id, "먹"]),
			]);
			names[e.run === 2 ? 1 : 0] = { ...shown };
			// 런잇트와이스는 보드별 패 이름을 "첫 보드 / 둘째 보드"로
			if (e.run === 2)
				for (const id in shown) shown[id] = `${madeHands[id]} / ${shown[id]}`;
			madeHands = shown;
		}
		if (e.type === "bounty") {
			const total = e.paid.reduce((n, p) => n + p.amount, 0);
			bounty = { playerId: e.playerId, total };
			add(delta, e.playerId, total);
			for (const p of e.paid) add(delta, p.playerId, -p.amount);
		}
	}
	const hand = room.hand;
	if (won.size > 0 && hand) {
		// 겨룬 팟에서 받은 사람이 승자(남는 베트 반환은 이긴 게 아니다). 금액은 받은 칩 - 낸 칩
		winners = {};
		const wins = boardWins(
			events,
			new Map(hand.players.map((p) => [p.playerId, p.committed])),
		);
		for (const p of hand.players) {
			if (wins.some((m) => m.has(p.playerId)))
				winners[p.playerId] = (won.get(p.playerId) ?? 0) - p.committed;
		}
		if (hand.board2)
			boardResults = wins.map((m, i) =>
				[...m].map(([playerId, amount]) => ({
					playerId,
					amount,
					hand: names[i]?.[playerId],
				})),
			);
	}
	const done = () => set({ room, winners, boardResults, madeHands, bounty });
	set({
		clockOffset: room.serverTime - Date.now(),
		lastActions: actions,
		sweep: sweepOf(prev.room?.hand, hand) ?? prev.sweep,
	});

	// 핸드를 끝낸 묶음의 스트리트는 베팅 없이 깔린 런아웃뿐이다(공개는 투표 때문에 앞 묶음일 수 있다)
	const runout =
		hand?.street === "complete"
			? events.flatMap((e) => (e.type === "street" ? [e] : []))
			: [];
	if (!hand || runout.length === 0) {
		done();
		return;
	}

	// 런아웃 중에는 정산 전 스택과 가린 보드를 보여준다
	const frame = (c1: number, c2: number): RoomState => ({
		...room,
		hand: {
			...hand,
			board: hand.board.slice(0, c1),
			board2: hand.board2?.slice(0, c2) ?? null,
			players: hand.players.map((p) => ({
				...p,
				stack: p.stack - (delta.get(p.playerId) ?? 0),
			})),
		},
	});
	let c1 =
		hand.board.length -
		runout.reduce((n, e) => n + (e.run ? 0 : e.cards.length), 0);
	let c2 = c1;
	set({ room: frame(c1, c2) });
	runout.forEach((e, i) => {
		if (e.run) c2 += e.cards.length;
		else c1 += e.cards.length;
		const next = frame(c1, c2);
		timers.push(
			setTimeout(() => set({ room: next }), (i + 0.5) * RUNOUT_STEP_MS),
		);
	});
	finish = done;
	timers.push(
		setTimeout(() => {
			finish = null;
			done();
		}, runout.length * RUNOUT_STEP_MS),
	);
}

/** 이전 스냅샷보다 팟에 새로 모인 칩(committed - bet 증가분)을 좌석별로 */
export function sweepOf(
	before: HandView | null | undefined,
	after: HandView | null,
): Store["sweep"] {
	if (!before || !after || before.handId !== after.handId) return null;
	const collected = (p: HandView["players"][number]) => p.committed - p.bet;
	const chips = after.players.flatMap((p) => {
		const old = before.players.find((o) => o.playerId === p.playerId);
		const amount = old ? collected(p) - collected(old) : 0;
		return amount > 0 ? [{ seat: p.seat, amount }] : [];
	});
	return chips.length > 0 ? { key: ++sweeps, chips } : null;
}
