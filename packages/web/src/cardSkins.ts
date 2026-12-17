import { create } from "zustand";

/** cards/fronts/<세트>/<카드>.svg|png, cards/backs/<이름>.svg|png. 넣으면 빌드할 때 자동으로 잡힌다 */
const frontFiles = import.meta.glob<string>(
	"./cards/fronts/*/*.{svg,png,webp}",
	{
		eager: true,
		query: "?url",
		import: "default",
	},
);
const backFiles = import.meta.glob<string>("./cards/backs/*.{svg,png,webp}", {
	eager: true,
	query: "?url",
	import: "default",
});

/** 경로에서 [폴더, 파일 이름(확장자 뺌)] */
const parts = (path: string) =>
	path
		.replace(/\.\w+$/, "")
		.split("/")
		.slice(-2) as [string, string];

/** 세트 → 카드 코드(As, Td) → URL. 파일 이름 10x도 Tx로 받는다 */
export const FRONTS: Record<string, Record<string, string>> = {};
for (const [path, url] of Object.entries(frontFiles)) {
	const [set, name] = parts(path);
	FRONTS[set] ??= {};
	FRONTS[set][name.replace(/^10/, "T")] = url;
}
export const BACKS: Record<string, string> = Object.fromEntries(
	Object.entries(backFiles).map(([path, url]) => [parts(path)[1], url]),
);

/** 이미지 없이 CSS로 그리는 기본 카드 */
export const CSS_SKIN = "css";
/** 테이블 색. index.css의 --color-felt·felt-deep·rail을 덮어쓴다(대화상자 바탕도 같이 바뀜) */
export const TABLES = {
	버건디: { felt: "#5b1e2b", "felt-deep": "#3e1420", rail: "#4a2f1d" },
	그린: { felt: "#1f5c3a", "felt-deep": "#133d26", rail: "#4a2f1d" },
	네이비: { felt: "#1d3557", "felt-deep": "#12233b", rail: "#3a2f28" },
	차콜: { felt: "#2f2f35", "felt-deep": "#1c1c21", rail: "#5a4632" },
} as const;
export type TableName = keyof typeof TABLES;

const KEY = "poker.cards";
type Skin = { front: string; back: string; table: TableName };

function load(): Skin {
	const fallback: Skin = { front: "classic", back: "classic", table: "버건디" };
	try {
		return { ...fallback, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
	} catch {
		return fallback;
	}
}

/** 내 브라우저에만 저장되는 카드 모양. 다른 사람 화면에는 영향 없음 */
export const useCardSkin = create<Skin>(load);
function apply(s: Skin) {
	localStorage.setItem(KEY, JSON.stringify(s));
	// 없어진 테마 이름이 저장돼 있으면 기본
	const colors = TABLES[s.table] ?? TABLES.버건디;
	for (const [k, v] of Object.entries(colors))
		document.documentElement.style.setProperty(`--color-${k}`, v);
}
apply(useCardSkin.getState());
useCardSkin.subscribe(apply);
