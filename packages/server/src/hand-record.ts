import type { HandEvent } from "engine";

export interface PlayerLine {
	playerId: string;
	seat: number;
	startStack: number;
	endStack: number;
	holeCards: string;
	vpip: boolean;
	pfr: boolean;
	showdown: boolean;
	/** 팟에서 번 칩(바운티 제외)이 양수 */
	won: boolean;
	bountyWon: number;
	bountyPaid: number;
}

/** 끝난 핸드의 이벤트 로그에서 플레이어별 결과와 통계 플래그를 뽑는다 */
export function summarize(log: readonly HandEvent[]): PlayerLine[] {
	const start = log[0];
	const end = log.at(-1);
	if (start?.type !== "handStart" || end?.type !== "handEnd")
		throw new Error("incomplete hand log");
	const lines = new Map<string, PlayerLine>(
		start.players.map((p) => [
			p.playerId,
			{
				playerId: p.playerId,
				seat: p.seat,
				startStack: p.stack,
				endStack: end.stacks[p.playerId] ?? 0,
				holeCards: "",
				vpip: false,
				pfr: false,
				showdown: false,
				won: false,
				bountyWon: 0,
				bountyPaid: 0,
			},
		]),
	);
	const line = (id: string) => lines.get(id) as PlayerLine;
	let preflop = true;
	let top = 0;
	for (const e of log) {
		if (e.type === "postBlind") top = Math.max(top, e.amount);
		else if (e.type === "dealHole")
			line(e.playerId).holeCards = e.cards.join("");
		else if (e.type === "street") preflop = false;
		else if (e.type === "action" && preflop) {
			const l = line(e.playerId);
			if (e.action !== "fold" && e.action !== "check") l.vpip = true;
			if (e.to > top) {
				if (e.action !== "call") l.pfr = true;
				top = e.to;
			}
		} else if (e.type === "showdown") {
			for (const h of e.hands) line(h.playerId).showdown = true;
			for (const id of e.mucked) line(id).showdown = true;
		} else if (e.type === "bounty")
			for (const p of e.paid) {
				line(p.playerId).bountyPaid += p.amount;
				line(e.playerId).bountyWon += p.amount;
			}
	}
	for (const l of lines.values())
		l.won = l.endStack - l.startStack - l.bountyWon + l.bountyPaid > 0;
	return [...lines.values()];
}
