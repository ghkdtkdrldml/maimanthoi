import type { Card as CardCode } from "engine";
import type { CSSProperties } from "react";
import { BACKS, FRONTS, useCardSkin } from "./cardSkins.ts";

// 4색 덱: 무늬를 색으로도 구분한다
const SUIT = {
	s: { glyph: "♠", color: "text-spade" },
	h: { glyph: "♥", color: "text-heart" },
	d: { glyph: "♦", color: "text-diamond" },
	c: { glyph: "♣", color: "text-club" },
} as const;

// 숫자는 카드 폭의 절반쯤. 좌석의 작은 카드도 읽혀야 한다
const SIZE = {
	sm: {
		box: "h-[52px] w-9",
		rank: "text-[20px]",
		suit: "text-[14px]",
		pip: "text-xl",
	},
	/** 가운데 보드. 휴대폰에서는 양옆 좌석 사이에 5장이 들어가게 줄인다 */
	board: {
		box: "h-14 w-10 sm:h-[72px] sm:w-[52px]",
		rank: "text-[22px] sm:text-[28px]",
		suit: "text-[15px] sm:text-[18px]",
		pip: "text-xl sm:text-3xl",
	},
	md: {
		box: "h-[72px] w-[52px]",
		rank: "text-[28px]",
		suit: "text-[18px]",
		pip: "text-3xl",
	},
} as const;

interface Props {
	card: CardCode | null;
	size?: keyof typeof SIZE;
	/** deal: 날아와 놓임, flip: 뒤집혀 공개 */
	anim?: "deal" | "flip";
	delayMs?: number;
	dim?: boolean;
	/** 미리보기용. 없으면 내가 고른 카드 모양 */
	skin?: { front: string; back: string };
}

/** card가 null이면 뒷면 */
export function Card({
	card,
	size = "md",
	anim,
	delayMs = 0,
	dim,
	skin: override,
}: Props) {
	const s = SIZE[size];
	const motion =
		anim === "deal" ? "animate-deal" : anim === "flip" ? "animate-flip" : "";
	const style: CSSProperties = { animationDelay: `${delayMs}ms` };
	const chosen = useCardSkin();
	const skin = override ?? chosen;
	const base = `${s.box} ${motion} relative shrink-0 rounded-md shadow-[0_2px_6px_rgb(0_0_0/0.45)] ${dim ? "opacity-50" : ""}`;

	// 고른 이미지가 있으면 그것, 없는 카드는 아래 CSS로 그린다
	const img = card ? FRONTS[skin.front]?.[card] : BACKS[skin.back];
	if (img)
		return (
			<div
				role="img"
				aria-label={card ?? "뒷면 카드"}
				style={style}
				className={`${base} overflow-hidden`}
			>
				<img src={img} alt="" draggable={false} className="h-full w-full" />
			</div>
		);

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

	const suit = SUIT[card[1] as keyof typeof SUIT];
	return (
		<div
			role="img"
			aria-label={card}
			style={style}
			className={`${base} card-face ${suit.color} border border-black/15`}
		>
			<span className="absolute left-0.5 top-0 flex flex-col items-center font-extrabold leading-none">
				<span className={`tracking-tighter ${s.rank}`}>
					{card[0] === "T" ? "10" : card[0]}
				</span>
				<span className={s.suit}>{suit.glyph}</span>
			</span>
			<span className={`absolute bottom-0 right-0.5 leading-none ${s.pip}`}>
				{suit.glyph}
			</span>
		</div>
	);
}
