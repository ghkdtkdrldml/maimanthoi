import { type CSSProperties, useEffect, useRef } from "react";
import type { RoomState } from "shared";
import { EMOTE_ICON } from "./emotes.ts";
import { besideSeat, type Pos } from "./seatPos.ts";
import type { useStore } from "./store.ts";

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

/** 상대를 누르면 그 좌석 옆에서 가운데 쪽으로 펼쳐지는 한 줄 메뉴. 다른 좌석에 가리지 않게 좌석 밖(테이블 바로 아래 층)에 그린다 */
export function EmoteMenu({
	pos,
	onPick,
	onClose,
}: {
	/** 상대 좌석 위치 */
	pos: Pos;
	onPick: (id: keyof typeof EMOTE_ICON) => void;
	onClose: () => void;
}) {
	const ref = useRef<HTMLDivElement>(null);
	useEffect(() => {
		// 메뉴 밖을 누르면 닫는다. 상대 좌석은 스스로 열고 닫으므로(다른 상대로 옮기기 포함) 뺀다
		const close = (e: PointerEvent) => {
			const t = e.target as Element;
			if (!ref.current?.contains(t) && !t.closest("[data-emote-seat]"))
				onClose();
		};
		document.addEventListener("pointerdown", close);
		return () => document.removeEventListener("pointerdown", close);
	}, [onClose]);
	return (
		<div
			ref={ref}
			style={besideSeat(pos)}
			className="absolute z-30 flex -translate-y-1/2 gap-1 overflow-x-auto overscroll-x-contain rounded-xl border border-ink/20 bg-felt-deep p-1 shadow-xl"
		>
			{Object.entries(EMOTE_ICON).map(([id, e]) => (
				<button
					key={id}
					type="button"
					aria-label={e.label}
					onClick={() => onPick(id as keyof typeof EMOTE_ICON)}
					className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-2xl hover:bg-black/30"
				>
					{e.icon}
				</button>
			))}
		</div>
	);
}
