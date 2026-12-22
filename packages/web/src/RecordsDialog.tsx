import { useEffect, useRef, useState } from "react";
import {
	type LedgerResponse,
	type MeResponse,
	RecoverRequestSchema,
	type RoomState,
	SessionResponseSchema,
	type SettlementResponse,
} from "shared";
import { getJson } from "./api.ts";
import { HandHistory } from "./HandReplay.tsx";
import { PinLock } from "./PinLogin.tsx";
import { loadSession, saveSession } from "./store.ts";

const btn = "min-h-11 rounded-lg border border-ink/30 px-3";
const TABS = {
	ledger: "원장·정산",
	hands: "핸드 기록",
	me: "내 기록",
} as const;
type Tab = keyof typeof TABS;

/** 원장과 정산, 핸드 히스토리와 리플레이, 누적 통계와 기기 이전 */
export function RecordsDialog({
	room,
	onClose,
}: {
	room: RoomState;
	onClose: () => void;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	const [tab, setTab] = useState<Tab>("ledger");
	useEffect(() => ref.current?.showModal(), []);
	return (
		<dialog
			ref={ref}
			onClose={onClose}
			className="m-auto w-[min(94vw,34rem)] rounded-2xl border border-brass/40 bg-felt-deep p-0 text-ink backdrop:bg-black/60 animate-banner"
		>
			<div className="flex flex-col gap-4 p-5 text-sm">
				<div role="tablist" className="flex gap-2">
					{(Object.keys(TABS) as Tab[]).map((t) => (
						<button
							key={t}
							type="button"
							role="tab"
							aria-selected={tab === t}
							onClick={() => setTab(t)}
							className={`${btn} ${tab === t ? "border-brass text-brass" : ""}`}
						>
							{TABS[t]}
						</button>
					))}
				</div>
				{tab === "ledger" && <Ledger roomId={room.roomId} />}
				{tab === "hands" && <HandHistory roomId={room.roomId} you={room.you} />}
				{tab === "me" && <Me />}
				<button
					type="button"
					onClick={() => ref.current?.close()}
					className={btn}
				>
					닫기
				</button>
			</div>
		</dialog>
	);
}

function Ledger({ roomId }: { roomId: string }) {
	const [ledger, setLedger] = useState<LedgerResponse | null>(null);
	const [settle, setSettle] = useState<SettlementResponse | null>(null);
	const [rate, setRate] = useState("");
	const [error, setError] = useState<string | null>(null);
	useEffect(() => {
		getJson<LedgerResponse>(`/api/rooms/${roomId}/ledger`)
			.then(setLedger)
			.catch((e) => setError(e.message));
	}, [roomId]);
	if (error) return <p className="text-muted">불러오지 못했습니다 ({error})</p>;
	if (!ledger) return <p className="text-muted">불러오는 중…</p>;
	const name = (id: string) =>
		ledger.rows.find((r) => r.playerId === id)?.nickname ?? "?";
	// 바운티가 있었던 방만 열을 보여준다
	const bounty = ledger.rows.some((r) => r.bounty !== 0);
	// 칩 1개당 금액. 화면에서만 계산한다
	const won = Math.max(Number(rate), 0);
	const lines =
		settle?.transfers.map(
			(t) =>
				`${name(t.from)} → ${name(t.to)} : ${t.amount}칩${won ? ` (${(t.amount * won).toLocaleString()}원)` : ""}`,
		) ?? [];
	return (
		<div className="flex flex-col gap-3">
			<table className="w-full text-right tabular-nums">
				<thead className="text-muted">
					<tr>
						<th className="text-left font-normal">이름</th>
						<th className="font-normal">바이인</th>
						<th className="font-normal">캐시아웃</th>
						<th className="font-normal">칩</th>
						<th className="font-normal">손익</th>
						{bounty && <th className="font-normal">바운티</th>}
					</tr>
				</thead>
				<tbody>
					{ledger.rows.map((r) => (
						<tr key={r.playerId}>
							<td className="truncate text-left">{r.nickname}</td>
							<td>{r.buyIn}</td>
							<td>{r.cashOut}</td>
							<td>{r.chips}</td>
							<td className={r.net >= 0 ? "text-brass" : "text-heart"}>
								{r.net > 0 ? "+" : ""}
								{r.net}
							</td>
							{bounty && (
								<td title="손익에 포함">
									{r.bounty > 0 ? "+" : ""}
									{r.bounty}
								</td>
							)}
						</tr>
					))}
				</tbody>
			</table>
			{ledger.handInProgress && (
				<p className="text-muted">
					진행 중인 핸드는 빼고, 마지막 핸드가 끝난 시점 기준입니다
				</p>
			)}
			<button
				type="button"
				className={btn}
				onClick={() =>
					getJson<SettlementResponse>(`/api/rooms/${roomId}/settlement`)
						.then(setSettle)
						.catch((e) => setError(e.message))
				}
			>
				정산하기
			</button>
			{settle && (
				<div className="flex flex-col gap-2">
					{lines.length === 0 ? (
						<p className="text-muted">주고받을 돈이 없습니다</p>
					) : (
						<ul>
							{lines.map((l) => (
								<li key={l}>{l}</li>
							))}
						</ul>
					)}
					{!settle.optimal && (
						<p className="text-muted">
							인원이 많아 최소 송금 횟수가 아닐 수 있습니다
						</p>
					)}
					<label className="flex items-center gap-2">
						칩 1개당
						<input
							inputMode="numeric"
							value={rate}
							onChange={(e) => setRate(e.target.value.replace(/\D/g, ""))}
							className="min-h-11 w-24 rounded-lg border border-ink/30 bg-transparent px-2"
						/>
						원
					</label>
					<button
						type="button"
						className={btn}
						onClick={() => navigator.clipboard.writeText(lines.join("\n"))}
					>
						복사
					</button>
				</div>
			)}
		</div>
	);
}

function Me() {
	const [me, setMe] = useState<MeResponse | null>(null);
	const [code, setCode] = useState("");
	const [msg, setMsg] = useState<string | null>(null);
	useEffect(() => {
		getJson<MeResponse>("/api/me/stats")
			.then(setMe)
			.catch((e) => setMsg(`불러오지 못했습니다 (${e.message})`));
	}, []);
	const recover = async () => {
		const body = RecoverRequestSchema.safeParse({ code });
		if (!body.success) return setMsg("코드 12자리를 확인하세요");
		const res = await fetch("/api/me/recover", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ code }),
		});
		const r = SessionResponseSchema.safeParse(await res.json());
		if (!res.ok || !r.success) return setMsg("맞는 코드가 없습니다");
		saveSession({
			token: r.data.token,
			nickname: loadSession().nickname ?? "",
		});
		location.reload();
	};
	const s = me?.stats;
	const pct = (n: number) =>
		s?.hands ? `${Math.round((n / s.hands) * 100)}%` : "-";
	return (
		<div className="flex flex-col gap-3">
			{s ? (
				<dl className="grid grid-cols-2 gap-x-4 gap-y-1 tabular-nums">
					<dt className="text-muted">핸드</dt>
					<dd>{s.hands}</dd>
					<dt className="text-muted">VPIP / PFR</dt>
					<dd>
						{pct(s.vpipHands)} / {pct(s.pfrHands)}
					</dd>
					<dt className="text-muted">쇼다운 승률</dt>
					<dd>
						{s.showdowns
							? `${Math.round((s.showdownWins / s.showdowns) * 100)}%`
							: "-"}
					</dd>
					<dt className="text-muted">총 손익</dt>
					<dd>{s.netChips}</dd>
					<dt className="text-muted">바운티 받음 / 냄</dt>
					<dd>
						{s.bountyWon} / {s.bountyPaid}
					</dd>
				</dl>
			) : (
				me && <p className="text-muted">이 서버는 기록을 저장하지 않습니다</p>
			)}
			{me && (
				<p>
					복구 코드{" "}
					<code className="font-mono text-brass">
						{me.recoveryCode.replace(/(.{4})(?=.)/g, "$1-")}
					</code>
					<br />
					<span className="text-muted">
						다른 기기에서 이 코드를 넣으면 기록을 이어받습니다. 남에게 보여주지
						마세요.
					</span>
				</p>
			)}
			{me && (
				<PinLock
					me={me}
					onLocked={(lockedName) => setMe({ ...me, lockedName })}
				/>
			)}
			<label className="flex flex-col gap-1">
				다른 기기의 복구 코드로 이어받기
				<span className="flex gap-2">
					<input
						value={code}
						onChange={(e) => setCode(e.target.value)}
						placeholder="XXXX-XXXX-XXXX"
						className="min-h-11 flex-1 rounded-lg border border-ink/30 bg-transparent px-2 font-mono"
					/>
					<button type="button" className={btn} onClick={recover}>
						이어받기
					</button>
				</span>
			</label>
			{msg && <p className="text-heart">{msg}</p>}
		</div>
	);
}
