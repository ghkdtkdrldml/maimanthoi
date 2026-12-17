import type { EmoteId } from "shared";

/** 이모티콘 그림. 서버 목록(shared EMOTES)에 ID를 더하고 여기에 그림을 붙인다 */
export const EMOTE_ICON: Record<EmoteId, { icon: string; label: string }> = {
	poop: { icon: "💩", label: "똥" },
	heart: { icon: "❤️", label: "하트" },
	tomato: { icon: "🍅", label: "토마토" },
	beer: { icon: "🍺", label: "맥주" },
	fire: { icon: "🔥", label: "불" },
	clap: { icon: "👏", label: "박수" },
};
/** 좌석에서 좌석까지 날아가서 머물다 사라지는 시간(index.css --animate-fly와 맞춘다) */
export const EMOTE_FLIGHT_MS = 2500;
