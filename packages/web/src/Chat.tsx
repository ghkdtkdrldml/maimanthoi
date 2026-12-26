import { useEffect, useRef, useState } from "react";
import type { ChatMessage, RoomState } from "shared";
import { besideSeat, type Pos } from "./seatPos.ts";
import { unreadCount } from "./store.ts";

const bubble =
	"pointer-events-none w-max max-w-28 rounded-xl bg-ink px-2 py-1 text-xs text-felt-deep shadow-lg animate-pop sm:max-w-48 sm:text-sm";

/** 베팅 영역 바로 위 왼쪽: 채팅 버튼, 열린 채팅창, 앉지 않은 사람의 말풍선 */
export function ChatDock({
	room,
	chat,
	bubbles,
	send,
}: {
	room: RoomState;
	chat: ChatMessage[];
	bubbles: ChatMessage[];
	send: (text: string) => void;
}) {
	const [open, setOpen] = useState(false);
	// 입장할 때 받은 지난 채팅은 읽은 것으로 친다
	const last = chat.at(-1)?.time ?? 0;
	const [readAt, setReadAt] = useState(last);
	const unread = open ? 0 : unreadCount(chat, readAt, room.you);
	const unseated = bubbles.filter(
		(m) => !room.seats.some((s) => s.playerId === m.from),
	);
	return (
		<div className="absolute bottom-full left-0 flex max-w-full flex-col items-start gap-2 pb-2">
			{open && (
				<ChatPanel
					chat={chat}
					send={send}
					enabled={room.settings.chatEnabled}
				/>
			)}
			<div className="flex items-end gap-2">
				<button
					type="button"
					onClick={() => {
						setOpen(!open);
						setReadAt(last);
					}}
					aria-expanded={open}
					aria-label={unread ? `채팅, 안 읽음 ${unread}개` : "채팅"}
					title="채팅"
					className={`relative grid h-11 w-11 place-items-center rounded-lg border bg-felt-deep ${open ? "border-brass text-brass" : "border-ink/30"}`}
				>
					<svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden>
						<path d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
					</svg>
					{unread > 0 && (
						<span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-brass px-1 text-[11px] font-bold text-felt-deep">
							{unread > 99 ? "99+" : unread}
						</span>
					)}
				</button>
				{!open &&
					unseated.map((m) => (
						<div key={m.id} className={bubble}>
							<b className="block truncate">{m.nickname}</b>
							<p className="line-clamp-3 break-words">{m.text}</p>
						</div>
					))}
			</div>
		</div>
	);
}

/** 말한 사람 좌석 옆(테이블 안쪽)에 잠깐 뜨는 말풍선 */
export function ChatBubbles({
	room,
	bubbles,
	pos,
}: {
	room: RoomState;
	bubbles: ChatMessage[];
	pos: (seat: number) => Pos;
}) {
	return bubbles.map((m) => {
		const seat = room.seats.find((s) => s.playerId === m.from)?.seat;
		if (seat === undefined) return null;
		return (
			<div
				key={m.id}
				style={besideSeat(pos(seat))}
				// 내 말풍선은 이름표 옆 베팅 대신 카드 옆에, 휴대폰의 아래쪽 옆 좌석은 내 카드를 가리지 않게 위로
				className={`pointer-events-none absolute z-30 -translate-y-1/2 ${m.from === room.you ? "-mt-16 ml-4" : Number.parseFloat(pos(seat).top) > 70 ? "max-sm:-mt-19" : ""}`}
			>
				<div className={bubble}>
					<p className="line-clamp-3 break-words">{m.text}</p>
				</div>
			</div>
		);
	});
}

function ChatPanel({
	chat,
	send,
	enabled,
}: {
	chat: ChatMessage[];
	send: (text: string) => void;
	enabled: boolean;
}) {
	const [text, setText] = useState("");
	const list = useRef<HTMLDivElement>(null);
	const last = chat.at(-1)?.id;
	// biome-ignore lint/correctness/useExhaustiveDependencies: 새 메시지가 오면 맨 아래로
	useEffect(() => {
		list.current?.scrollTo({ top: list.current.scrollHeight });
	}, [last]);
	return (
		<section
			aria-label="채팅"
			className="flex w-80 max-w-full flex-col gap-2 rounded-xl border border-ink/20 bg-felt-deep p-2 text-sm shadow-xl"
		>
			<div ref={list} role="log" className="h-40 overflow-y-auto sm:h-64">
				{chat.map((m) => (
					<p key={m.id} className="break-words">
						<span className="font-semibold text-brass">{m.nickname}</span>{" "}
						{m.text}
					</p>
				))}
			</div>
			{enabled ? (
				<form
					className="flex gap-2"
					onSubmit={(e) => {
						e.preventDefault();
						if (!text.trim()) return;
						send(text.trim());
						setText("");
					}}
				>
					<input
						value={text}
						maxLength={200}
						onChange={(e) => setText(e.target.value)}
						aria-label="채팅 입력"
						className="min-h-11 min-w-0 flex-1 rounded-lg bg-black/40 px-3"
					/>
					<button
						type="submit"
						className="min-h-11 rounded-lg border border-ink/30 px-3"
					>
						보내기
					</button>
				</form>
			) : (
				<p className="text-xs text-muted">호스트가 채팅을 껐습니다</p>
			)}
		</section>
	);
}
