import { type RoomSettings, RoomSettingsSchema } from "shared";

type NumberKey = {
	[K in keyof RoomSettings]: RoomSettings[K] extends number ? K : never;
}[keyof RoomSettings];

const FIELDS: { key: NumberKey; label: string }[] = [
	{ key: "smallBlind", label: "스몰 블라인드" },
	{ key: "bigBlind", label: "빅 블라인드" },
	{ key: "buyIn", label: "바이인" },
	{ key: "turnSeconds", label: "차례 시간(초)" },
	{ key: "nextHandSeconds", label: "다음 핸드까지(초)" },
	{ key: "maxPlayers", label: "최대 인원" },
];

type BoolKey = {
	[K in keyof RoomSettings]: RoomSettings[K] extends boolean ? K : never;
}[keyof RoomSettings];

const TOGGLES: { key: BoolKey; label: string }[] = [
	{ key: "autoStartHands", label: "다음 핸드 자동 시작" },
	{ key: "showEquity", label: "올인 승률 표시" },
	{ key: "chatEnabled", label: "채팅" },
	{ key: "emotesEnabled", label: "이모티콘" },
	{ key: "runItTwice", label: "런잇트와이스 투표" },
	{ key: "bountyEnabled", label: "7-2 바운티 (BB 배수)" },
];

export const settingsValid = (s: RoomSettings) =>
	RoomSettingsSchema.safeParse(s).success;

/** 방 만들기와 게임 중 설정 창이 같이 쓰는 입력칸 */
export function SettingsFields({
	value,
	onChange,
}: {
	value: RoomSettings;
	onChange: (s: RoomSettings) => void;
}) {
	return (
		<>
			<div className="grid grid-cols-2 gap-3">
				{FIELDS.map((f) => (
					<label key={f.key} className="flex flex-col gap-1">
						<span className="text-sm">{f.label}</span>
						<input
							type="number"
							min={1}
							value={value[f.key]}
							onChange={(e) =>
								onChange({ ...value, [f.key]: Number(e.target.value) })
							}
							className="min-h-11 rounded-lg bg-black/40 px-3 text-right"
						/>
					</label>
				))}
			</div>
			<label className="flex items-center justify-between gap-3">
				<span className="text-sm">리바이</span>
				<select
					value={value.rebuyMode}
					onChange={(e) =>
						onChange({
							...value,
							rebuyMode: e.target.value as RoomSettings["rebuyMode"],
						})
					}
					className="min-h-11 rounded-lg bg-black/40 px-3"
				>
					<option value="auto">본인 확인 후 바로</option>
					<option value="approval">호스트 승인</option>
				</select>
			</label>
			{TOGGLES.map((t) => (
				<div key={t.key} className="flex min-h-11 items-center gap-2">
					<label className="flex flex-1 items-center justify-between gap-3">
						<span className="text-sm">{t.label}</span>
						<input
							type="checkbox"
							checked={value[t.key]}
							onChange={(e) =>
								onChange({ ...value, [t.key]: e.target.checked })
							}
							className="h-5 w-5 accent-brass"
						/>
					</label>
					{/* 꺼져 있어도 금액을 미리 바꿔 둘 수 있다 */}
					{t.key === "bountyEnabled" && (
						<input
							type="number"
							min={1}
							max={100}
							aria-label="바운티 금액(BB 배수)"
							value={value.bountyAmount}
							onChange={(e) =>
								onChange({ ...value, bountyAmount: Number(e.target.value) })
							}
							className="min-h-11 w-20 rounded-lg bg-black/40 px-3 text-right"
						/>
					)}
				</div>
			))}
			{!settingsValid(value) && (
				<p className="text-sm text-heart">
					빅 블라인드는 스몰 이상, 바이인은 빅 블라인드 이상이어야 합니다. 차례
					시간은 5~300초, 다음 핸드까지는 1~30초, 최대 인원은 2~9명, 바운티는 BB
					1~100배.
				</p>
			)}
		</>
	);
}
