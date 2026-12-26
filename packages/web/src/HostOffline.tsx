import { useEffect, useState } from "react";
import type { RoomState } from "shared";

/** 호스트가 끊긴 동안의 배너. hostClaimAt이 지나면 앉은 사람이 호스트를 이어받을 수 있다 */
export function HostOffline({
	room,
	clockOffset,
	onClaim,
}: {
	room: RoomState;
	clockOffset: number;
	onClaim: () => void;
}) {
	const [now, setNow] = useState(Date.now());
	const claimAt = room.hostClaimAt;
	const offline = claimAt !== null;
	useEffect(() => {
		if (!offline) return;
		setNow(Date.now());
		const t = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(t);
	}, [offline]);
	if (!offline) return null;
	const seated = room.seats.some((s) => s.playerId === room.you);
	const left = Math.ceil((claimAt - now - clockOffset) / 1000);
	return (
		<div className="flex min-h-11 items-center justify-between gap-3 rounded bg-black/50 px-3 py-1 text-sm text-muted">
			<span>
				호스트가 오프라인입니다
				{seated && left > 0 && `. ${left}초 뒤 이어받을 수 있습니다`}
			</span>
			{seated && left <= 0 && (
				<button
					type="button"
					onClick={onClaim}
					className="min-h-11 shrink-0 rounded-lg bg-brass px-3 font-semibold text-felt-deep"
				>
					호스트 이어받기
				</button>
			)}
		</div>
	);
}
