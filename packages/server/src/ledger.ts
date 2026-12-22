import type { HandEvent, HandState } from "engine";
import type { LedgerEntry, LedgerRow, RoomSnapshot } from "shared";
import { type Member, newMember } from "./member.ts";
import type { Room } from "./room.ts";
import type { SavedRoom } from "./store.ts";

/** 칩이 생기거나 나가는 길은 모두 여기를 지난다. DB가 있으면 스냅샷과 같이 저장 */
export function record(
	room: Room,
	playerId: string,
	type: LedgerEntry["type"],
	amount: number,
): void {
	const entry = { playerId, type, amount, time: Date.now() };
	room.ledger.push(entry);
	room.opts.store?.ledger(room, entry);
}

/** 강퇴로 나가는 사람의 남은 칩. 진행 중 핸드에 없을 때만 부른다 */
export function cashOut(room: Room, m: Member): void {
	const amount = m.stack + m.addOn;
	if (amount > 0) {
		Object.assign(m, { stack: 0, addOn: 0 });
		record(room, m.id, "CASH_OUT", amount);
	}
}

/** 끝난 핸드의 스택과 바운티를 멤버에 옮기고, 떠나는 사람은 좌석을 비운다(강퇴면 캐시아웃) */
export function finishHand(room: Room, s: HandState, log: HandEvent[]): void {
	for (const p of s.players) {
		const m = room.members.get(p.id);
		if (m) m.stack = p.stack;
	}
	const addBounty = (id: string, n: number) => {
		const m = room.members.get(id);
		if (m) m.bounty += n;
	};
	for (const e of log)
		if (e.type === "bounty")
			for (const p of e.paid) {
				addBounty(p.playerId, -p.amount);
				addBounty(e.playerId, p.amount);
			}
	for (const m of room.members.values())
		if (m.leaving) {
			m.away ??= { seat: m.seat as number, hand: room.runner.handsPlayed };
			Object.assign(m, { leaving: false, seat: null });
			if (room.banned.has(m.id)) cashOut(room, m);
		}
}

/** 핸드 중이면 그 사람 stack은 핸드 시작 전 값이라 마지막 핸드 종료 시점 기준이 된다 */
export function ledgerRows(room: Room): LedgerRow[] {
	const rows = new Map<string, LedgerRow>();
	for (const e of room.ledger) {
		const m = room.members.get(e.playerId);
		let row = rows.get(e.playerId);
		if (!row) {
			const chips = m ? m.stack + m.addOn : 0;
			row = {
				playerId: e.playerId,
				nickname: m?.nickname ?? "?",
				buyIn: 0,
				cashOut: 0,
				chips,
				net: chips,
				bounty: m?.bounty ?? 0,
			};
			rows.set(e.playerId, row);
		}
		if (e.type === "CASH_OUT") row.cashOut += e.amount;
		else row.buyIn += e.amount;
		row.net = row.chips + row.cashOut - row.buyIn;
	}
	return [...rows.values()];
}

export function toSnapshot(room: Room): RoomSnapshot {
	const { live, blinds } = room.runner;
	// 진행 중 핸드는 복원 때 버리므로 그 핸드 시작 전 값을 저장한다
	const handsPlayed = room.runner.handsPlayed - (live ? 1 : 0);
	const saved = blinds.saved(live, handsPlayed);
	return {
		started: room.started,
		handsPlayed,
		button: saved.button,
		bbSeats: saved.bbSeats,
		members: [...room.members.values()].map((m) => ({
			id: m.id,
			nickname: m.nickname,
			// 핸드 중에 떠나는 사람은 핸드 끝에 좌석을 비운다
			seat: m.leaving ? null : m.seat,
			stack: m.stack,
			addOn: m.addOn,
			boughtIn: m.boughtIn,
			sittingOut: m.sittingOut,
			bounty: m.bounty,
			...saved.debt(m),
		})),
		banned: [...room.banned],
	};
}

/** 재시작 후 마지막 스냅샷으로 방을 되살린다. 진행 중이던 핸드는 버린다(칩은 핸드 시작 전으로) */
export function restore(room: Room, saved: SavedRoom): void {
	room.ledger = saved.ledger;
	const s = saved.snapshot;
	if (!s) return;
	room.started = s.started;
	room.runner.handsPlayed = s.handsPlayed;
	for (const id of s.banned) room.banned.add(id);
	for (const x of s.members)
		room.members.set(x.id, {
			...newMember(x.id, x.nickname),
			...x,
			connected: false,
			offlineSince: Date.now(),
		});
	room.runner.blinds.button = s.button;
	room.runner.blinds.bbSeats = s.bbSeats;
	room.runner.schedule();
}
