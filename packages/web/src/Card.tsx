import type { Card as CardCode } from "engine";
import type { CSSProperties } from "react";

// 4색 덱: 무늬를 색으로도 구분한다
const SUIT = {
	s: { glyph: "♠", color: "text-spade" },
	h: { glyph: "♥", color: "text-heart" },
	d: { glyph: "♦", color: "text-diamond" },
	c: { glyph: "♣", color: "text-club" },
} as const;

const SIZE = {
	sm: {
		box: "h-[52px] w-9",
		corner: "text-[11px]",
		pip: "text-xl",
		face: "text-xl",
	},
	md: {
		box: "h-[72px] w-[52px]",
		corner: "text-sm",
		pip: "text-3xl",
		face: "text-3xl",
	},
	lg: {
		box: "h-24 w-[68px]",
		corner: "text-base",
		pip: "text-4xl",
		face: "text-4xl",
	},
} as const;

interface Props {
	card: CardCode | null;
	size?: keyof typeof SIZE;
	/** deal: 날아와 놓임, flip: 뒤집혀 공개 */
	anim?: "deal" | "flip";
	delayMs?: number;
	dim?: boolean;
}

/** card가 null이면 뒷면 */
export function Card({ card, size = "md", anim, delayMs = 0, dim }: Props) {
	const s = SIZE[size];
	const motion =
		anim === "deal"
			? "motion-safe:animate-deal"
			: anim === "flip"
				? "motion-safe:animate-flip"
				: "";
	const style: CSSProperties = { animationDelay: `${delayMs}ms` };
	const base = `${s.box} ${motion} relative shrink-0 rounded-md shadow-[0_2px_6px_rgb(0_0_0/0.45)] ${dim ? "opacity-50" : ""}`;

	if (!card)
		return (
			<div
				role="img"
				aria-label="뒷면 카드"
				style={style}
				className={`${base} card-back border border-brass/70`}
			>
				<div className="absolute inset-1 rounded-sm border border-brass/50" />
			</div>
		);

	const rank = card[0] === "T" ? "10" : card[0];
	const suit = SUIT[card[1] as keyof typeof SUIT];
	const court = rank === "J" || rank === "Q" || rank === "K";
	const corner = (
		<span
			className={`flex flex-col items-center font-bold leading-none ${s.corner}`}
		>
			<span className="font-face">{rank}</span>
			<span>{suit.glyph}</span>
		</span>
	);
	return (
		<div
			role="img"
			aria-label={card}
			style={style}
			className={`${base} card-face ${suit.color} border border-black/15`}
		>
			<div className="absolute left-0.5 top-0.5">{corner}</div>
			{size !== "sm" && (
				<div className="absolute bottom-0.5 right-0.5 rotate-180">{corner}</div>
			)}
			<div className="absolute inset-0 grid place-items-center">
				{court ? (
					// 그림 카드: 테두리 안에 큰 세리프 글자
					<span
						className={`grid place-items-center rounded-sm border border-current/40 px-1 font-face font-bold ${s.face} ${size === "sm" ? "mt-3" : ""}`}
					>
						{rank}
					</span>
				) : (
					<span className={`${s.pip} ${size === "sm" ? "mt-3" : ""}`}>
						{suit.glyph}
					</span>
				)}
			</div>
		</div>
	);
}
