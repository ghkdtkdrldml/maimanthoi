import type { HandConfig, HandEvent } from "engine";
import { z } from "zod";

const chips = z.number().int().nonnegative();

// 원장과 정산

export const LedgerTypeSchema = z.enum(["BUY_IN", "ADD_ON", "CASH_OUT"]);
export const LedgerEntrySchema = z.object({
	playerId: z.string(),
	type: LedgerTypeSchema,
	amount: chips,
	time: z.number(),
});
export type LedgerEntry = z.infer<typeof LedgerEntrySchema>;

export const LedgerRowSchema = z.object({
	playerId: z.string(),
	nickname: z.string(),
	/** 바이인과 추가 바이인 합계 */
	buyIn: chips,
	cashOut: chips,
	/** 마지막 핸드 종료 시점 칩(다음 핸드에 더해질 칩 포함) */
	chips,
	/** chips + cashOut − buyIn */
	net: z.number().int(),
	/** net 가운데 7-2 바운티로 받은 칩 − 낸 칩 */
	bounty: z.number().int(),
});
export type LedgerRow = z.infer<typeof LedgerRowSchema>;

export const LedgerResponseSchema = z.object({
	entries: z.array(LedgerEntrySchema),
	rows: z.array(LedgerRowSchema),
	/** 진행 중 핸드가 있으면 그 핸드는 빼고 계산했다 */
	handInProgress: z.boolean(),
});
export type LedgerResponse = z.infer<typeof LedgerResponseSchema>;

export const SettlementResponseSchema = z.object({
	transfers: z.array(
		z.object({ from: z.string(), to: z.string(), amount: chips }),
	),
	/** false면 인원이 많아 최소 송금이 아닐 수 있다 */
	optimal: z.boolean(),
	handInProgress: z.boolean(),
});
export type SettlementResponse = z.infer<typeof SettlementResponseSchema>;

// 핸드 히스토리

export const HandSummarySchema = z.object({
	id: z.string(),
	handNo: z.number().int(),
	endedAt: z.string(),
	players: z.array(
		z.object({
			playerId: z.string(),
			nickname: z.string(),
			net: z.number().int(),
		}),
	),
});
export type HandSummary = z.infer<typeof HandSummarySchema>;

/** 비공개 카드는 서버가 빼고 보낸다(dealHole은 본인 것만) */
export const HandDetailSchema = z.object({
	id: z.string(),
	roomId: z.string(),
	handNo: z.number().int(),
	config: z.custom<HandConfig>(),
	players: z.array(
		z.object({
			playerId: z.string(),
			nickname: z.string(),
			seat: z.number().int(),
		}),
	),
	events: z.array(z.custom<HandEvent>()),
});
export type HandDetail = z.infer<typeof HandDetailSchema>;

// 누적 통계와 기기 이전

export const StatsSchema = z.object({
	hands: z.number().int(),
	vpipHands: z.number().int(),
	pfrHands: z.number().int(),
	showdowns: z.number().int(),
	showdownWins: z.number().int(),
	netChips: z.number().int(),
	bountyWon: z.number().int(),
	bountyPaid: z.number().int(),
});
export type Stats = z.infer<typeof StatsSchema>;
export const MeResponseSchema = z.object({
	playerId: z.string(),
	recoveryCode: z.string(),
	/** PIN으로 잠근 닉네임(소문자). 없으면 null */
	lockedName: z.string().nullable(),
	/** DB가 없으면 null */
	stats: StatsSchema.nullable(),
});
export type MeResponse = z.infer<typeof MeResponseSchema>;

/** 하이픈·공백·소문자는 무시한다 */
export const RecoverRequestSchema = z.object({
	code: z
		.string()
		.max(40)
		.transform((s) => s.replace(/[^0-9a-z]/gi, "").toUpperCase())
		.pipe(z.string().length(12)),
});
export type RecoverRequest = z.infer<typeof RecoverRequestSchema>;

// 서버 재시작 복구용 방 스냅샷(DB Room.snapshot). 마지막 핸드 종료 또는 원장 변경 시점

export const RoomSnapshotSchema = z.object({
	started: z.boolean(),
	handsPlayed: z.number().int().nonnegative(),
	members: z.array(
		z.object({
			id: z.string(),
			nickname: z.string(),
			seat: z.number().int().nullable(),
			stack: chips,
			addOn: chips,
			boughtIn: z.boolean(),
			sittingOut: z.boolean(),
			// 아래 셋은 M10에 추가. 예전 스냅샷은 기본값
			owesBB: z.boolean().default(false),
			away: z
				.object({ seat: z.number().int(), hand: z.number().int() })
				.nullable()
				.default(null),
			// M12. 이 방에서 바운티로 받은 칩 − 낸 칩
			bounty: z.number().int().default(0),
		}),
	),
	banned: z.array(z.string()),
	button: z.number().int().nullable().default(null),
	/** 핸드별 BB 좌석(BlindBook) */
	bbSeats: z.array(z.number().int()).default([]),
});
export type RoomSnapshot = z.infer<typeof RoomSnapshotSchema>;
