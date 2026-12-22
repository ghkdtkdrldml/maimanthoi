import type { HandEvent } from "engine";
import {
	type LedgerEntry,
	type RoomSettings,
	RoomSettingsSchema,
	type RoomSnapshot,
	RoomSnapshotSchema,
} from "shared";
import type { Db } from "./db.ts";
import type { Prisma } from "./generated/prisma/client.ts";
import { summarize } from "./hand-record.ts";
import { toSnapshot } from "./ledger.ts";
import type { LiveHand } from "./live-hand.ts";
import type { Room } from "./room.ts";

export interface SavedRoom {
	id: string;
	hostId: string;
	settings: RoomSettings;
	snapshot: RoomSnapshot | null;
	ledger: LedgerEntry[];
}

/** 엔진 타입은 interface라 Prisma Json 타입과 구조만 맞고 이름이 안 맞는다 */
const json = (v: object) => v as Prisma.InputJsonObject;

/** 이 시간 안에 바뀐 방만 재시작 때 되살린다 */
const RESTORE_WINDOW_MS = 24 * 3600_000;

/**
 * 게임 진행을 막지 않도록 쓰기는 기다리지 않는다. 방마다 한 줄로 세워 스냅샷이 순서대로 쌓이게 한다.
 * 저장이 실패하면 로그만 남긴다(진행 중 게임은 메모리가 정답).
 */
export class Store {
	readonly db: Db;
	#queues = new Map<string, Promise<void>>();
	#onError: (e: unknown) => void;

	constructor(db: Db, onError: (e: unknown) => void) {
		this.db = db;
		this.#onError = onError;
	}

	createRoom(room: Room): Promise<unknown> {
		return this.db.room.create({
			data: { id: room.id, hostId: room.hostId, settings: room.settings },
		});
	}

	/** 호스트 위임과 설정 변경. 재시작 복원과 기록 API 권한이 DB 값을 읽는다 */
	saveRoom(room: Room): void {
		const { hostId, settings } = room;
		this.#run(room.id, () =>
			this.db.room.update({
				where: { id: room.id },
				data: { hostId, settings },
			}),
		);
	}

	ledger(room: Room, e: LedgerEntry): void {
		const snapshot = toSnapshot(room);
		this.#run(room.id, () =>
			this.db.$transaction([
				this.db.ledgerEntry.create({
					data: {
						roomId: room.id,
						playerId: e.playerId,
						type: e.type,
						amount: e.amount,
						createdAt: new Date(e.time),
					},
				}),
				this.db.room.update({ where: { id: room.id }, data: { snapshot } }),
			]),
		);
	}

	/** 핸드 기록, 통계, 스냅샷을 한 트랜잭션으로 */
	saveHand(room: Room, h: LiveHand): void {
		const snapshot = toSnapshot(room);
		// 저장은 나중에 돌므로 지금 시점 로그를 떠 둔다(뒤에 붙는 공개는 show가 따로 넣는다)
		const log = [...h.log];
		const lines = summarize(log);
		const db = this.db;
		const nick = (id: string) => room.members.get(id)?.nickname ?? "?";
		this.#run(room.id, () =>
			db.$transaction([
				db.hand.create({
					data: {
						id: h.id,
						roomId: room.id,
						handNo: h.no,
						dealerSeat: h.state.config.buttonSeat,
						config: json(h.state.config),
						draws: h.draws,
						startedAt: new Date(h.startedAt),
						endedAt: new Date(),
						players: {
							create: lines.map(({ bountyWon, bountyPaid, ...l }) => ({
								...l,
								nickname: nick(l.playerId),
							})),
						},
						events: {
							create: log.map((e, seq) => ({
								seq,
								type: e.type,
								payload: json(e),
							})),
						},
					},
				}),
				...lines.map((l) => {
					const add = {
						hands: 1,
						vpipHands: +l.vpip,
						pfrHands: +l.pfr,
						showdowns: +l.showdown,
						showdownWins: +(l.showdown && l.won),
						netChips: l.endStack - l.startStack,
						bountyWon: l.bountyWon,
						bountyPaid: l.bountyPaid,
					};
					const inc = Object.fromEntries(
						Object.entries(add).map(([k, v]) => [k, { increment: v }]),
					);
					return db.playerStats.upsert({
						where: { playerId: l.playerId },
						create: { playerId: l.playerId, ...add },
						update: inc,
					});
				}),
				db.room.update({ where: { id: room.id }, data: { snapshot } }),
			]),
		);
	}

	/** 핸드가 끝난 뒤 카드 보여주기. 같은 방 큐라 핸드 저장 뒤에 붙는다 */
	show(roomId: string, handId: string, event: HandEvent): void {
		this.#run(roomId, async () => {
			const seq = await this.db.handEvent.count({ where: { handId } });
			await this.db.handEvent.create({
				data: { handId, seq, type: event.type, payload: json(event) },
			});
		});
	}

	async loadRooms(): Promise<SavedRoom[]> {
		const rows = await this.db.room.findMany({
			where: {
				closedAt: null,
				updatedAt: { gt: new Date(Date.now() - RESTORE_WINDOW_MS) },
			},
			include: { ledger: { orderBy: { createdAt: "asc" } } },
		});
		return rows.flatMap((r) => {
			const settings = RoomSettingsSchema.safeParse(r.settings);
			const snapshot = RoomSnapshotSchema.nullable().safeParse(r.snapshot);
			if (!settings.success || !snapshot.success) return [];
			return [
				{
					id: r.id,
					hostId: r.hostId,
					settings: settings.data,
					snapshot: snapshot.data,
					ledger: r.ledger.map((e) => ({
						playerId: e.playerId,
						type: e.type,
						amount: e.amount,
						time: e.createdAt.getTime(),
					})),
				},
			];
		});
	}

	closeRoom(room: Room): void {
		const snapshot = toSnapshot(room);
		this.#run(room.id, () =>
			this.db.room.update({
				where: { id: room.id },
				data: { snapshot, closedAt: new Date() },
			}),
		);
	}

	/** 테스트와 종료 시 남은 쓰기를 기다린다 */
	async flush(): Promise<void> {
		await Promise.all(this.#queues.values());
	}

	#run(roomId: string, fn: () => Promise<unknown>): void {
		const prev = this.#queues.get(roomId) ?? Promise.resolve();
		this.#queues.set(
			roomId,
			prev.then(fn).then(
				() => {},
				(e) => this.#onError(e),
			),
		);
	}
}
