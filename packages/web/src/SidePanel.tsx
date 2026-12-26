import { useEffect, useRef, useState } from "react";
import type { ChatMessage, RoomState } from "shared";
import type { RoomActions } from "./useRoomSocket.ts";

const btn = "min-h-11 rounded-lg border border-ink/30 px-3";
const iconBtn = `${btn} grid min-w-11 place-items-center`;
const icon = "h-5 w-5 fill-current";
const box = "flex flex-col gap-2 rounded-xl bg-black/30 p-2 text-sm";

/** 채팅과 호스트 정지 메뉴. 플레이어 관리는 헤더의 PlayersDialog */
export function SidePanel({
	room,
	chat,
	actions,
}: {
	room: RoomState;
	chat: ChatMessage[];
	actions: RoomActions;
}) {
	return (
		<aside className="flex flex-col gap-3 lg:w-72 lg:shrink-0">
			{room.hostId === room.you && <HostMenu room={room} actions={actions} />}
			<Chat
				chat={chat}
				send={actions.chat}
				enabled={room.settings.chatEnabled}
			/>
		</aside>
	);
}

function Chat({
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
	// biome-ignore lint/correctness/useExhaustiveDependencies: 새 메시지가 오면 맨 아래로
	useEffect(() => {
		list.current?.scrollTo({ top: list.current.scrollHeight });
	}, [chat.length]);
	return (
		<section aria-label="채팅" className={box}>
			<div ref={list} role="log" className="h-32 overflow-y-auto lg:h-64">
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
					<button type="submit" className={btn}>
						보내기
					</button>
				</form>
			) : (
				<p className="text-xs text-muted">호스트가 채팅을 껐습니다</p>
			)}
		</section>
	);
}

function HostMenu({
	room,
	actions,
}: {
	room: RoomState;
	actions: RoomActions;
}) {
	const paused = room.pausedAt !== null || room.pauseAfterHand;
	return (
		<section aria-label="호스트 메뉴" className={box}>
			<div className="flex flex-wrap gap-2">
				{paused ? (
					<button type="button" onClick={actions.resume} className={btn}>
						{room.pausedAt !== null ? "재개" : "정지 예약 취소"}
					</button>
				) : (
					<>
						<button
							type="button"
							onClick={() => actions.pause("now")}
							aria-label="즉시 정지"
							title="즉시 정지"
							className={iconBtn}
						>
							<svg viewBox="0 0 24 24" className={icon} aria-hidden>
								<path d="M6 4h4v16H6zM14 4h4v16h-4z" />
							</svg>
						</button>
						<button
							type="button"
							onClick={() => actions.pause("afterHand")}
							aria-label="핸드 끝나고 정지"
							title="핸드 끝나고 정지"
							className={iconBtn}
						>
							<svg viewBox="0 0 24 24" className={icon} aria-hidden>
								<path d="M5 5h14v14H5z" />
							</svg>
						</button>
					</>
				)}
			</div>
		</section>
	);
}
