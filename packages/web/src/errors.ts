/** 서버 오류 코드 → 화면 문구 */
export const ERRORS: Record<string, string> = {
	ROOM_NOT_FOUND: "방이 없습니다. 주소를 확인하거나 홈에서 새로 만드세요.",
	ROOM_CLOSED: "호스트가 방을 닫았습니다. 원장·정산은 기록에서 볼 수 있습니다.",
	NICKNAME_TAKEN: "이 방에 같은 닉네임이 있습니다. 다른 닉네임을 쓰세요.",
	NICKNAME_LOCKED: "다른 사람이 PIN으로 잠근 닉네임입니다.",
	SEAT_TAKEN: "이미 누가 앉은 자리입니다.",
	NOT_HOST: "호스트만 할 수 있습니다.",
	HOST_PRESENT: "이미 호스트가 있거나 아직 이어받을 수 없습니다.",
	NOT_YOUR_TURN: "내 차례가 아닙니다.",
	PAUSED: "일시정지 중입니다.",
	KICKED: "호스트가 방에서 내보냈습니다.",
	REPLACED: "다른 창에서 이 방에 들어와 여기 연결을 끊었습니다.",
	REBUY_DENIED: "호스트가 리바이를 거절했습니다.",
	NOT_BUSTED: "칩이 0이고 진행 중인 핸드가 없을 때만 리바이할 수 있습니다.",
	RATE_LIMITED: "너무 빠릅니다. 잠시 뒤 다시 보내세요.",
	CHAT_DISABLED: "호스트가 채팅을 껐습니다.",
	EMOTES_DISABLED: "호스트가 이모티콘을 껐습니다.",
};
/** 서버가 연결을 끊은 경우. 다시 연결하지 않으니 메시지를 계속 보여준다 */
export const FATAL = ["KICKED", "REPLACED", "ROOM_CLOSED"];
