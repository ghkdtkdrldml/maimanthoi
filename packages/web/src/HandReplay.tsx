import type { Card as CardCode, HandEvent } from "engine";
import { useEffect, useState } from "react";
import type { HandDetail, HandSummary } from "shared";
import { getJson } from "./api.ts";
import { Card } from "./Card.tsx";
import { ACTION, CATEGORY } from "./present.ts";
import { refundOf } from "./result.ts";

const btn = "min-h-11 rounded-lg border border-ink/30 px-3 disabled:opacity-40";
const SPEEDS = [1500, 800, 400];

/** 핸드 목록. 고르면 리플레이 */
export function HandHistory({ roomId, you }: { roomId: string; you: string }) {
	const [hands, setHands] = useState<HandSummary[] | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [open, setOpen] = useState<string | null>(null);
	useEffect(() => {
		getJson<HandSummary[]>(`/api/rooms/${roomId}/hands`)
			.then(setHands)
			.catch((e) => setError(e.message));
	}, [roomId]);
	if (open)
		return <HandReplay handId={open} you={you} onBack={() => setOpen(null)} />;
	if (error) return <p className="text-muted">불러오지 못했습니다 ({error})</p>;
	if (!hands) return <p className="text-muted">불러오는 중…</p>;
	if (hands.length === 0)
		return <p className="text-muted">끝난 핸드가 없습니다</p>;
	return (
		<ul className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto">
			{hands.map((h) => {
				const mine = h.players.find((p) => p.playerId === you)?.net;
				return (
					<li key={h.id}>
						<button
							type="button"
							onClick={() => setOpen(h.id)}
							className="flex min-h-11 w-full items-center gap-3 rounded-lg border border-ink/20 px-3 text-left"
						>
							<span className="font-semibold">#{h.handNo}</span>
							<span className="truncate text-muted">
								{h.players.map((p) => p.nickname).join(", ")}
							</span>
							{mine !== undefined && (
								<span
									className={`ml-auto tabular-nums ${mine >= 0 ? "text-brass" : "text-heart"}`}
								>
									{mine > 0 ? "+" : ""}
									{mine}
								</span>
							)}
						</button>
					</li>
				);
			})}
		</ul>
	);
}

/** you·onBack은 기록 창에서만 준다. /h/핸드id로 바로 열면 없다 */
export function HandReplay({
	handId,
	you,
	onBack,
}: {
	handId: string;
	you?: string;
	onBack?: () => void;
}) {
	const [hand, setHand] = useState<HandDetail | null>(null);
	const [step, setStep] = useState(0);
	const [playing, setPlaying] = useState(false);
	const [speed, setSpeed] = useState(0);
	const [error, setError] = useState<string | null>(null);
	useEffect(() => {
		getJson<HandDetail>(`/api/hands/${handId}`)
			.then(setHand)
			.catch((e) => setError(e.message));
	}, [handId]);
	const last = (hand?.events.length ?? 1) - 1;
	useEffect(() => {
		if (!playing) return;
		if (step >= last) return setPlaying(false);
		const t = setTimeout(() => setStep((s) => s + 1), SPEEDS[speed]);
		return () => clearTimeout(t);
	}, [playing, step, last, speed]);
	if (!hand)
		return (
			<p className="text-muted">
				{error ? `불러오지 못했습니다 (${error})` : "불러오는 중…"}
			</p>
		);

	const name = (id: string) =>
		hand.players.find((p) => p.playerId === id)?.nickname ?? "?";
	const shown = hand.events.slice(0, step + 1);
	// 화면에 그릴 것만 모은다(규칙 계산 없음): 보드, 공개된 홀카드, 로그 문구
	const boards: CardCode[][] = [[], []];
	// 둘째 보드 이벤트에는 새로 깐 카드만 있다. 앞부분은 첫 보드와 공유한다
	const second = hand.events.flatMap((e) =>
		e.type === "street" && e.run === 2 ? e.cards : [],
	);
	const refund = replayRefund(hand);
	const holes = new Map<string, CardCode[]>();
	for (const e of shown) {
		if (e.type === "street") {
			if (e.run === 2 && boards[1]?.length === 0)
				boards[1].push(...(boards[0]?.slice(0, 5 - second.length) ?? []));
			boards[e.run === 2 ? 1 : 0]?.push(...e.cards);
		}
		if (e.type === "dealHole") holes.set(e.playerId, e.cards);
		if (e.type === "reveal" || e.type === "showdown")
			for (const h of e.hands) holes.set(h.playerId, h.cards);
		if (e.type === "bounty") holes.set(e.playerId, e.cards);
	}
	return (
		<div className="flex flex-col gap-3">
			{onBack && (
				<button
					type="button"
					onClick={onBack}
					className="self-start text-brass"
				>
					← 목록
				</button>
			)}
			<h3 className="font-bold">
				핸드 #{hand.handNo} · 블라인드 {hand.config.smallBlind}/
				{hand.config.bigBlind}
			</h3>
			{boards.map(
				(b, i) =>
					b.length > 0 && (
						<div
							key={`board${i === 0 ? 1 : 2}`}
							className="flex items-center gap-1"
						>
							{second.length > 0 && (
								<span className="w-12 text-xs text-muted">보드 {i + 1}</span>
							)}
							{b.map((c) => (
								<Card key={c} card={c} size="sm" />
							))}
						</div>
					),
			)}
			<ul className="flex flex-col gap-1">
				{hand.players.map((p) => (
					<li key={p.playerId} className="flex items-center gap-2">
						<span
							className={`w-24 truncate ${p.playerId === you ? "text-brass" : ""}`}
						>
							{p.nickname}
						</span>
						{(holes.get(p.playerId) ?? [null, null]).map((c, i) => (
							<Card key={c ?? `back${i}`} card={c} size="sm" />
						))}
					</li>
				))}
			</ul>
			<ol
				className="max-h-40 overflow-y-auto rounded-lg bg-black/20 p-2 text-xs"
				aria-live="polite"
			>
				{shown.map((e, i) => {
					const text = describe(e, name, refund, second.length > 0);
					// biome-ignore lint/suspicious/noArrayIndexKey: 이벤트 순서가 곧 정체성
					return text && <li key={i}>{text}</li>;
				})}
			</ol>
			<div className="flex flex-wrap items-center gap-2">
				<button
					type="button"
					className={btn}
					disabled={step === 0}
					onClick={() => setStep(step - 1)}
				>
					이전
				</button>
				<button
					type="button"
					className={btn}
					onClick={() => {
						if (step >= last) setStep(0);
						setPlaying(step >= last || !playing);
					}}
				>
					{playing ? "멈춤" : "재생"}
				</button>
				<button
					type="button"
					className={btn}
					disabled={step >= last}
					onClick={() => setStep(step + 1)}
				>
					다음
				</button>
				<button
					type="button"
					className={btn}
					onClick={() => setSpeed((speed + 1) % SPEEDS.length)}
				>
					속도 {speed + 1}x
				</button>
				<span className="ml-auto text-muted tabular-nums">
					{step + 1}/{last + 1}
				</span>
			</div>
		</div>
	);
}

/** 낸 칩 = 시작 − 끝 + 받은 칩(팟·바운티) − 낸 바운티. 이걸로 돌려받은 초과 베팅을 찾는다 */
function replayRefund(hand: HandDetail) {
	const committed = new Map<string, number>();
	const add = (id: string, n: number) =>
		committed.set(id, (committed.get(id) ?? 0) + n);
	for (const e of hand.events) {
		if (e.type === "handStart")
			for (const p of e.players) add(p.playerId, p.stack);
		if (e.type === "handEnd")
			for (const id in e.stacks) add(id, -(e.stacks[id] ?? 0));
		if (e.type === "potAwarded")
			for (const w of e.winners) add(w.playerId, w.amount);
		if (e.type === "bounty")
			for (const p of e.paid) {
				add(e.playerId, p.amount);
				add(p.playerId, -p.amount);
			}
	}
	return refundOf(committed);
}

function describe(
	e: HandEvent,
	name: (id: string) => string,
	refund: ReturnType<typeof refundOf>,
	twice: boolean,
): string | null {
	const board = !twice
		? ""
		: "run" in e && e.run === 2
			? "보드 2: "
			: "보드 1: ";
	switch (e.type) {
		case "postBlind":
			return `${name(e.playerId)} ${e.blind === "sb" ? "스몰" : "빅"} 블라인드 ${e.amount}`;
		case "action":
			return `${name(e.playerId)} ${ACTION[e.action]}${e.to ? ` ${e.to}` : ""}`;
		case "street":
			return `── ${e.run === 2 ? "두 번째 보드 " : ""}${e.cards.join(" ")}`;
		case "showdown":
			return (
				board +
				e.hands
					.map((h) => `${name(h.playerId)} ${CATEGORY[h.category]}`)
					.join(", ")
			);
		case "potAwarded":
			if (
				refund &&
				e.run !== 2 &&
				e.amount === refund.amount &&
				e.winners.length === 1 &&
				e.winners[0]?.playerId === refund.playerId
			)
				return `${name(refund.playerId)} 초과 베팅 ${refund.amount} 돌려받음`;
			return (
				board +
				e.winners.map((w) => `${name(w.playerId)} +${w.amount}`).join(", ")
			);
		case "reveal":
			return `${e.hands.map((h) => name(h.playerId)).join(", ")} 카드 공개`;
		case "bounty":
			return `${name(e.playerId)} 7-2 바운티`;
		default:
			return null;
	}
}
