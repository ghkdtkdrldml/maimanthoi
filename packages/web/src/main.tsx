import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HandReplay } from "./HandReplay.tsx";
import { Home } from "./Home.tsx";
import { Table } from "./Table.tsx";
import "./index.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root not found");

// shortcut: 라우터 없이 경로 세 개만 본다. history·ledger 화면(M8)에서 라우팅 정리
const roomId = location.pathname.match(/^\/r\/([\w-]+)/)?.[1];
// 방이 사라진 뒤에도 핸드 하나를 볼 수 있다
const handId = location.pathname.match(/^\/h\/([\w-]+)/)?.[1];

createRoot(root).render(
	<StrictMode>
		{roomId ? (
			<Table roomId={roomId} />
		) : handId ? (
			<main className="mx-auto flex max-w-md flex-col gap-4 p-5 text-sm">
				<a href="/" className="font-bold text-brass">
					홈
				</a>
				<HandReplay handId={handId} />
			</main>
		) : (
			<Home />
		)}
	</StrictMode>,
);
