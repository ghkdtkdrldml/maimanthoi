export const RANKS = "23456789TJQKA";
export const SUITS = "cdhs";

export type Rank =
	"2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "T" | "J" | "Q" | "K" | "A";
export type Suit = "c" | "d" | "h" | "s";
/** 예: "As", "Td", "2c" */
export type Card = `${Rank}${Suit}`;

/** 2..14 (A=14) */
export function rankValue(card: Card): number {
	return RANKS.indexOf(card[0] as Rank) + 2;
}

export function suitOf(card: Card): Suit {
	return card[1] as Suit;
}

export function isCard(value: string): value is Card {
	return (
		value.length === 2 &&
		RANKS.includes(value[0] as string) &&
		SUITS.includes(value[1] as string)
	);
}
