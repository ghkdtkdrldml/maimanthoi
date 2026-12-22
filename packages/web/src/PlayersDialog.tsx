import { useEffect, useRef, useState } from "react";
import type { RoomState, SeatView } from "shared";
import type { RoomActions } from "./useRoomSocket.ts";

const btn = "min-h-11 rounded-lg border border-ink/30 px-3";

/** 호스트용 플레이어 관리: 착석한 사람 목록, 리바이 승인, 칩 추가, 강퇴, 호스트 넘기기, 관전자 */
export function PlayersDialog({
	room,
	actions,
	onClose,
}: {
	room: RoomState;
	actions: RoomActions;
	onClose: () => void;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	useEffect(() => ref.current?.showModal(), []);
	return (
		<dialog
			ref={ref}
			onClose={onClose}
			className="m-auto w-[min(92vw,28rem)] rounded-2xl border border-brass/40 bg-felt-deep p-0 text-ink backdrop:bg-black/60 animate-banner"
		>
			<div className="flex flex-col gap-4 p-5 text-sm">
				<h2 className="text-lg font-bold">플레이어 관리</h2>
				{room.seats.length === 0 ? (
					<p className="text-muted">아직 앉은 사람이 없습니다</p>
				) : (
					<ul className="flex flex-col gap-3">
						{room.seats.map((s) => (
							<PlayerRow
								key={s.playerId}
								seat={s}
								self={s.playerId === room.you}
								buyIn={room.settings.buyIn}
								actions={actions}
							/>
						))}
					</ul>
				)}
				<h3 className="font-bold">관전 {room.spectators.length}명</h3>
				<ul className="flex flex-col gap-2">
					{room.spectators.map((s) => (
						<li key={s.playerId} className="flex items-center gap-2">
							<span className="min-w-0 flex-1 truncate">{s.nickname}</span>
							{s.playerId !== room.you && (
								<TransferButton
									nickname={s.nickname}
									onConfirm={() => actions.transferHost(s.playerId)}
								/>
							)}
						</li>
					))}
				</ul>
				<button
					type="button"
					onClick={() => ref.current?.close()}
					className="min-h-11 rounded-lg border border-ink/30"
				>
					닫기
				</button>
			</div>
		</dialog>
	);
}

function PlayerRow({
	seat,
	self,
	buyIn,
	actions,
}: {
	seat: SeatView;
	self: boolean;
	buyIn: number;
	actions: RoomActions;
}) {
	const [amount, setAmount] = useState(buyIn);
	const id = seat.playerId;
	return (
		<li className="flex flex-wrap items-center gap-2">
			<span className="min-w-0 flex-1 truncate">
				{seat.nickname}{" "}
				<span className="text-muted">{seat.stack.toLocaleString()}</span>
			</span>
			{seat.rebuyRequested && (
				<>
					<button
						type="button"
						onClick={() => actions.rebuyDecision(id, true)}
						className="min-h-11 rounded-lg bg-brass px-3 font-semibold text-felt-deep"
					>
						리바이 승인
					</button>
					<button
						type="button"
						onClick={() => actions.rebuyDecision(id, false)}
						className={btn}
					>
						거절
					</button>
				</>
			)}
			<input
				type="number"
				min={1}
				value={amount}
				onChange={(e) => setAmount(Number(e.target.value))}
				aria-label={`${seat.nickname}에게 줄 칩`}
				className="min-h-11 w-20 rounded-lg bg-black/40 px-2 text-right"
			/>
			<button
				type="button"
				disabled={!Number.isInteger(amount) || amount < 1}
				onClick={() => actions.addChips(id, amount)}
				title="다음 핸드부터 반영"
				className={`${btn} disabled:opacity-40`}
			>
				칩 추가
			</button>
			{!self && (
				<TransferButton
					nickname={seat.nickname}
					onConfirm={() => actions.transferHost(id)}
				/>
			)}
			{!self && (
				<button
					type="button"
					onClick={() =>
						confirm(
							`${seat.nickname}님을 내보낼까요? 다시 들어올 수 없습니다.`,
						) && actions.kick(id)
					}
					className={`${btn} text-heart`}
				>
					강퇴
				</button>
			)}
		</li>
	);
}

function TransferButton({
	nickname,
	onConfirm,
}: {
	nickname: string;
	onConfirm: () => void;
}) {
	return (
		<button
			type="button"
			onClick={() =>
				confirm(
					`${nickname}님에게 호스트를 넘길까요? 되돌리려면 그 사람이 다시 넘겨야 합니다.`,
				) && onConfirm()
			}
			className={btn}
		>
			호스트 넘기기
		</button>
	);
}
