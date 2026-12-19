import { type Card, HAND_CATEGORIES, type HandEvent, isCard } from "engine";
import { z } from "zod";

export * from "./history.ts";

const card = z.custom<Card>((v) => typeof v === "string" && isCard(v));
const chips = z.number().int().nonnegative();
const id = z.string().min(1).max(64);

export const NicknameSchema = z
	.string()
	.trim()
	.min(1)
	.max(20)
	.regex(/^[^<>&"'`]+$/);

// HTTP

export const SessionRequestSchema = z.object({ nickname: NicknameSchema });
export type SessionRequest = z.infer<typeof SessionRequestSchema>;
export const SessionResponseSchema = z.object({
	token: z.string(),
	playerId: id,
});
export type SessionResponse = z.infer<typeof SessionResponseSchema>;

/** 닉네임 잠금 PIN. 숫자 4~6자리 */
export const PinSchema = z.string().regex(/^\d{4,6}$/);
export const SetPinRequestSchema = z.object({ pin: PinSchema });
export type SetPinRequest = z.infer<typeof SetPinRequestSchema>;
/** 응답은 SessionResponse. 다른 기기 토큰은 그대로 둔다 */
export const PinLoginRequestSchema = z.object({
	nickname: NicknameSchema,
	pin: PinSchema,
});
export type PinLoginRequest = z.infer<typeof PinLoginRequestSchema>;

const RoomSettingsFields = z.object({
	smallBlind: z.number().int().positive(),
	bigBlind: z.number().int().positive(),
	buyIn: z.number().int().positive(),
	turnSeconds: z.number().int().min(5).max(300),
	/** 핸드가 끝나고 다음 핸드까지 쉬는 시간. 카드 보여주기를 누를 시간이기도 하다 */
	nextHandSeconds: z.number().int().min(1).max(30).default(6),
	/** auto: 칩이 0이면 본인이 눌러 바로 리바이, approval: 호스트 승인 */
	rebuyMode: z.enum(["auto", "approval"]).default("auto"),
	chatEnabled: z.boolean().default(true),
	/** 7-2 바운티. 금액은 BB 배수 */
	bountyEnabled: z.boolean().default(false),
	bountyAmount: z.number().int().min(1).max(100).default(2),
	/** 올인으로 베팅이 끝나면 남은 보드를 두 번 돌릴지 투표 */
	runItTwice: z.boolean().default(false),
	emotesEnabled: z.boolean().default(true),
});
export const RoomSettingsSchema = RoomSettingsFields.refine(
	(s) => s.bigBlind >= s.smallBlind && s.buyIn >= s.bigBlind,
	{
		message: "bigBlind >= smallBlind, buyIn >= bigBlind",
	},
);
export type RoomSettings = z.infer<typeof RoomSettingsSchema>;
export const DEFAULT_SETTINGS: RoomSettings = {
	smallBlind: 1,
	bigBlind: 2,
	buyIn: 200,
	turnSeconds: 30,
	nextHandSeconds: 6,
	rebuyMode: "auto",
	chatEnabled: true,
	bountyEnabled: false,
	bountyAmount: 2,
	runItTwice: false,
	emotesEnabled: true,
};
/** host:updateSettings. 바꿀 항목만 보낸다. 합친 결과를 RoomSettingsSchema로 다시 검사한다 */
export const UpdateSettingsSchema = RoomSettingsFields.partial();
export type UpdateSettingsPayload = z.infer<typeof UpdateSettingsSchema>;
/** 올인 런아웃을 3-1-1로 보여줄 때 스트리트 사이 간격(ms). 서버는 다음 핸드를 그만큼 늦춘다 */
export const RUNOUT_STEP_MS = 1200;
/** 런잇트와이스 투표 시간. 무응답은 반대 */
export const RIT_VOTE_MS = 10_000;
/** 이모티콘 ID. 그림은 web이 정한다 */
export const EMOTES = [
	"poop",
	"heart",
	"tomato",
	"beer",
	"fire",
	"clap",
] as const;
export type EmoteId = (typeof EMOTES)[number];
/** 한 사람이 이모티콘을 던질 수 있는 최소 간격 */
export const EMOTE_INTERVAL_MS = 2000;
export const CreateRoomRequestSchema = z.object({
	settings: RoomSettingsSchema.optional(),
});
export type CreateRoomRequest = z.infer<typeof CreateRoomRequestSchema>;
export const RoomInfoSchema = z.object({
	id,
	players: z.number().int(),
	smallBlind: z.number().int(),
	bigBlind: z.number().int(),
});
export type RoomInfo = z.infer<typeof RoomInfoSchema>;

// 클라이언트 → 서버

export const JoinSchema = z.object({
	roomId: id,
	nickname: NicknameSchema,
	token: z.string().max(200).optional(),
});
export type JoinPayload = z.infer<typeof JoinSchema>;
export const SitSchema = z.object({
	seatIndex: z.number().int().min(0).max(9),
});
export type SitPayload = z.infer<typeof SitSchema>;
export const ShowCardsSchema = z.object({ handId: id });
export type ShowCardsPayload = z.infer<typeof ShowCardsSchema>;
export const ChatSendSchema = z.object({
	text: z.string().trim().min(1).max(200),
});
export type ChatSendPayload = z.infer<typeof ChatSendSchema>;
export const RebuySchema = z.object({ cancel: z.boolean().optional() });
export type RebuyPayload = z.infer<typeof RebuySchema>;
export const TargetSchema = z.object({ playerId: id });
export type TargetPayload = z.infer<typeof TargetSchema>;
export const AddChipsSchema = z.object({
	playerId: id,
	amount: z.number().int().positive().max(1_000_000_000),
});
export type AddChipsPayload = z.infer<typeof AddChipsSchema>;
export const RebuyDecisionSchema = z.object({
	playerId: id,
	approve: z.boolean(),
});
export type RebuyDecisionPayload = z.infer<typeof RebuyDecisionSchema>;
export const PauseSchema = z.object({ mode: z.enum(["now", "afterHand"]) });
export type PausePayload = z.infer<typeof PauseSchema>;
export const RitVoteSchema = z.object({ handId: id, agree: z.boolean() });
export type RitVotePayload = z.infer<typeof RitVoteSchema>;
export const EmoteThrowSchema = z.object({
	targetPlayerId: id,
	emoteId: z.enum(EMOTES),
});
export type EmoteThrowPayload = z.infer<typeof EmoteThrowSchema>;
export const PlayerActionSchema = z.discriminatedUnion("type", [
	z.object({ handId: id, type: z.enum(["fold", "check", "call", "allIn"]) }),
	z.object({ handId: id, type: z.enum(["bet", "raise"]), amount: chips }),
]);
export type PlayerActionPayload = z.infer<typeof PlayerActionSchema>;
export const JoinAckSchema = z.union([
	z.object({ ok: z.literal(true), playerId: id, token: z.string() }),
	z.object({ ok: z.literal(false), code: z.string() }),
]);
export type JoinAck = z.infer<typeof JoinAckSchema>;

// 서버 → 클라이언트

export const SeatViewSchema = z.object({
	playerId: id,
	nickname: z.string(),
	seat: z.number().int(),
	stack: chips,
	connected: z.boolean(),
	/** 끊긴 시각(서버 ms). 접속 중이면 null */
	offlineSince: z.number().nullable(),
	/** 핸드 중 일어남. 차례 전 폴드 신호가 되므로 본인에게만 true */
	leaving: z.boolean(),
	/** 자리비움. 진행 중 핸드에 있는 동안은 본인에게만 true */
	sittingOut: z.boolean(),
	/** 승인 리바이 대기 중 */
	rebuyRequested: z.boolean(),
});
export const HandPlayerViewSchema = z.object({
	playerId: id,
	seat: z.number().int(),
	stack: chips,
	bet: chips,
	committed: chips,
	folded: z.boolean(),
	allIn: z.boolean(),
	/** 쇼다운·올인·카드 보여주기로 모두에게 공개됐는지 */
	shown: z.boolean(),
	/** 본인 카드이거나 쇼다운·올인으로 공개된 카드만. 아니면 null */
	hole: z.array(card).nullable(),
});
export const HandViewSchema = z.object({
	handId: id,
	street: z.enum(["preflop", "flop", "turn", "river", "complete"]),
	board: z.array(card),
	/** 런잇트와이스 두 번째 보드(앞부분은 board와 같다). 아니면 null */
	board2: z.array(card).nullable(),
	pot: chips,
	/** 지난 스트리트까지 모인 칩의 메인·사이드팟(혼자 남은 초과분 제외). 비었으면 아직 없음 */
	pots: z.array(chips),
	buttonSeat: z.number().int(),
	players: z.array(HandPlayerViewSchema),
	toAct: id.nullable(),
	/** 서버 시각(ms) 기준 마감. 클라이언트가 시간차를 보정한다 */
	deadline: z.number().nullable(),
	/** 본인 홀카드와 보드로 지금 만든 패 등급. 본인이 핸드에 없으면 null */
	made: z.enum(HAND_CATEGORIES).nullable(),
	/** 올인 런아웃 단계별 승률(0..1). board는 그 단계의 보드 장수, run은 몇 번째 보드. 런아웃이 없으면 null */
	equity: z
		.array(
			z.object({
				run: z.number().int().min(1).max(2),
				board: z.number().int(),
				win: z.record(z.string(), z.number().min(0).max(1)),
			}),
		)
		.nullable(),
	/** 런잇트와이스 투표 중. pending은 아직 투표 안 한 사람 */
	rit: z
		.object({ deadline: z.number().nullable(), pending: z.array(id) })
		.nullable(),
	/** 본인 차례일 때만 */
	legal: z
		.object({
			actions: z.array(
				z.enum(["fold", "check", "call", "bet", "raise", "allIn"]),
			),
			callAmount: chips,
			minRaiseTo: chips,
			maxRaiseTo: chips,
		})
		.nullable(),
});
export const RoomStateSchema = z.object({
	seq: z.number().int(),
	serverTime: z.number(),
	roomId: id,
	you: id,
	hostId: id,
	started: z.boolean(),
	hostOnline: z.boolean(),
	/** 일시정지 시각(서버 ms). 정지 중이 아니면 null */
	pausedAt: z.number().nullable(),
	/** 현재 핸드가 끝나면 정지 */
	pauseAfterHand: z.boolean(),
	settings: RoomSettingsSchema,
	seats: z.array(SeatViewSchema),
	hand: HandViewSchema.nullable(),
});
export type RoomState = z.infer<typeof RoomStateSchema>;
export type HandView = z.infer<typeof HandViewSchema>;
export type HandPlayerView = z.infer<typeof HandPlayerViewSchema>;
export type SeatView = z.infer<typeof SeatViewSchema>;
export const ErrorSchema = z.object({ code: z.string(), message: z.string() });
export type ErrorPayload = z.infer<typeof ErrorSchema>;
export const ChatMessageSchema = z.object({
	id,
	from: id,
	nickname: z.string(),
	text: z.string(),
	time: z.number(),
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;
/** 서버가 보관하는 최근 채팅 수 */
export const CHAT_HISTORY = 100;
export const EmoteThrownSchema = z.object({
	from: id,
	to: id,
	emoteId: z.enum(EMOTES),
});
export type EmoteThrown = z.infer<typeof EmoteThrownSchema>;

/** dealHole을 뺀 공개 핸드 이벤트에 handId를 붙인다. dealHole은 본인에게만 간다. */
export type HandEventPayload = { handId: string; event: HandEvent };

export interface ClientToServerEvents {
	"room:join": (p: JoinPayload, ack: (r: JoinAck) => void) => void;
	"seat:sit": (p: SitPayload) => void;
	"seat:stand": () => void;
	"player:action": (p: PlayerActionPayload) => void;
	"host:startGame": () => void;
	/** 다음 핸드부터 적용 */
	"host:updateSettings": (p: UpdateSettingsPayload) => void;
	/** 핸드가 끝난 뒤 내 홀카드를 모두에게 보여준다 */
	"hand:show": (p: ShowCardsPayload) => void;
	"seat:sitout": () => void;
	"seat:sitin": () => void;
	/** 칩이 0일 때만. cancel이면 승인 대기 요청 취소 */
	"player:rebuy": (p: RebuyPayload) => void;
	"chat:send": (p: ChatSendPayload) => void;
	/** 다음 핸드 시작 때 반영 */
	"host:addChips": (p: AddChipsPayload) => void;
	"host:rebuyDecision": (p: RebuyDecisionPayload) => void;
	/** 진행 중 핸드가 있으면 그 핸드 끝에 좌석을 비운다. 다시 입장할 수 없다 */
	"host:kick": (p: TargetPayload) => void;
	"host:pause": (p: PausePayload) => void;
	"host:resume": () => void;
	/** 진행 중 핸드는 버리고 모두 내보낸다. 기록은 남고 다시 들어올 수 없다 */
	"host:closeRoom": () => void;
	/** 런잇트와이스 동의. 한 명이라도 반대하면 한 번만 돌린다 */
	"player:ritVote": (p: RitVotePayload) => void;
	"emote:throw": (p: EmoteThrowPayload) => void;
}
export interface ServerToClientEvents {
	"room:state": (s: RoomState) => void;
	"hand:event": (e: HandEventPayload) => void;
	error: (e: ErrorPayload) => void;
	"chat:message": (m: ChatMessage) => void;
	/** 입장할 때 한 번. 최근 CHAT_HISTORY개 */
	"chat:history": (m: ChatMessage[]) => void;
	/** 연출만. 상태에 영향 없음 */
	"emote:thrown": (e: EmoteThrown) => void;
}
