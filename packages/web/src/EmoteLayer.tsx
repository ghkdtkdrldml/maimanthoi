import type { CSSProperties } from "react";
import type { RoomState } from "shared";
import { EMOTE_ICON } from "./emotes.ts";
import type { useStore } from "./store.ts";

type Pos = { left: string; top: string };

/** 날아가는 이모티콘. 움직임을 줄이면 도착 좌석에만 잠깐 보인다 */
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
						className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 text-4xl motion-safe:animate-fly"
					>
						{EMOTE_ICON[e.emoteId].icon}
					</span>
				);
			})}
		</>
	);
}
