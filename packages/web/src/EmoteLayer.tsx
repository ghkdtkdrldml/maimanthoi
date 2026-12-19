import { type CSSProperties, useEffect, useRef } from "react";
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

/** 스트리트가 끝나면 좌석 앞 베팅 칩이 가운데 팟으로 날아간다. key가 같으면 새 스냅샷에도 다시 시작하지 않는다 */
export function ChipSweep({
	sweep,
	pos,
}: {
	sweep: ReturnType<typeof useStore.getState>["sweep"];
	pos: (seat: number) => Pos;
}) {
	return sweep?.chips.map((c) => {
		const from = pos(c.seat);
		const style = {
			left: "50%",
			top: "50%",
			"--x0": from.left,
			"--y0": from.top,
		} as CSSProperties;
		return (
			<span
				key={`${sweep.key}-${c.seat}`}
				aria-hidden
				style={style}
				className="chip pointer-events-none absolute z-10 h-5 w-5 rounded-full opacity-0 shadow animate-sweep"
			/>
		);
	});
}

/** 좌석을 누르면 뜨는 이모티콘 고르기. side는 좌석의 가로 위치(cos, 왼쪽 -1 ~ 오른쪽 1) */
export function EmoteMenu({
	side,
	onPick,
	onClose,
}: {
	side: number;
	onPick: (id: keyof typeof EMOTE_ICON) => void;
	onClose: () => void;
}) {
	const ref = useRef<HTMLDivElement>(null);
	useEffect(() => {
		// 메뉴와 그 좌석(부모) 밖을 누르면 닫는다. 좌석 자체는 열고 닫기 토글이라 뺀다
		const close = (e: PointerEvent) => {
			if (!ref.current?.parentElement?.contains(e.target as Node)) onClose();
		};
		document.addEventListener("pointerdown", close);
		return () => document.removeEventListener("pointerdown", close);
	}, [onClose]);
	// 양옆 좌석은 테이블 안쪽으로 펼쳐 화면 밖으로 잘리지 않게 한다. 좁은 화면은 두 줄
	const align =
		side < -0.3
			? "left-0"
			: side > 0.3
				? "right-0"
				: "left-1/2 -translate-x-1/2";
	return (
		<div
			ref={ref}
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
