import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Home } from "./Home.tsx";
import { Table } from "./Table.tsx";
import "./index.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root not found");

// shortcut: 라우터 없이 경로 두 개만 본다. history·ledger 화면(M8)에서 라우팅 정리
const roomId = location.pathname.match(/^\/r\/([\w-]+)/)?.[1];

createRoot(root).render(
	<StrictMode>{roomId ? <Table roomId={roomId} /> : <Home />}</StrictMode>,
);
