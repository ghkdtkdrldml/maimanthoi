import type { CSSProperties } from "react";
import type { RoomState } from "shared";
import { EMOTE_ICON } from "./emotes.ts";
import type { useStore } from "./store.ts";

type Pos = { left: string; top: string };

/** 날아가는 이모티콘 */
export function EmoteLayer({
	room,
	emotes,
	pos,
}: {
	room: RoomState;
	emotes: ReturnType<typeof useStore.getState>["emotes"];
	pos: (seat: number) => Pos;
}) {
	const seatOf = (id: string) =>
		room.seats.find((s) => s.playerId === id)?.seat;
	return (
		<>
			{emotes.map((e) => {
				const to = seatOf(e.to);
				if (to === undefined) return null;
				const from = pos(seatOf(e.from) ?? to);
				const end = pos(to);
				const style = {
					...end,
					"--x0": from.left,
					"--y0": from.top,
					"--x1": end.left,
					"--y1": end.top,
				} as CSSProperties;
				return (
					<span
						key={e.key}
						aria-hidden
						style={style}
						className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 text-4xl animate-fly"
					>
						{EMOTE_ICON[e.emoteId].icon}
					</span>
				);
			})}
		</>
	);
}

/** 좌석을 누르면 뜨는 이모티콘 고르기. side는 좌석의 가로 위치(cos, 왼쪽 -1 ~ 오른쪽 1) */
export function EmoteMenu({
	side,
	onPick,
}: {
	side: number;
	onPick: (id: keyof typeof EMOTE_ICON) => void;
}) {
	// 양옆 좌석은 테이블 안쪽으로 펼쳐 화면 밖으로 잘리지 않게 한다. 좁은 화면은 두 줄
	const align =
		side < -0.3
			? "left-0"
			: side > 0.3
				? "right-0"
				: "left-1/2 -translate-x-1/2";
	return (
		<div
			className={`absolute bottom-full z-20 mb-1 grid grid-cols-4 gap-1 rounded-xl bg-felt-deep p-1 shadow-xl sm:grid-cols-7 ${align}`}
		>
			{Object.entries(EMOTE_ICON).map(([id, e]) => (
				<button
					key={id}
					type="button"
					aria-label={e.label}
					onClick={() => onPick(id as keyof typeof EMOTE_ICON)}
					className="grid h-11 w-11 place-items-center rounded-lg text-2xl hover:bg-black/30"
				>
					{e.icon}
				</button>
			))}
		</div>
	);
}
