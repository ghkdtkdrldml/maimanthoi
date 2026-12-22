import { z } from "zod";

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
	/** 올인 대결 승률 표시. 꺼도 카드는 공개된다 */
	showEquity: z.boolean().default(true),
	/** 끄면 핸드가 끝날 때마다 호스트가 다음 핸드를 시작한다 */
	autoStartHands: z.boolean().default(true),
	/** 착석 인원 상한. 이미 앉은 사람은 그대로 둔다 */
	maxPlayers: z.number().int().min(2).max(9).default(9),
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
	showEquity: true,
	autoStartHands: true,
	maxPlayers: 9,
};
/** host:updateSettings. 바꿀 항목만 보낸다. 합친 결과를 RoomSettingsSchema로 다시 검사한다 */
export const UpdateSettingsSchema = RoomSettingsFields.partial();
export type UpdateSettingsPayload = z.infer<typeof UpdateSettingsSchema>;
