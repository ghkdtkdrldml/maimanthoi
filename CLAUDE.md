# 포커 웹앱 (PokerNow 스타일)

텍사스 홀덤 캐시게임 실시간 웹앱. 설계 문서는 docs/ 아래에 있다. 작업을 시작하면 docs/STATUS.md부터 읽는다.
docs/DESIGN.md가 없으면 사용자에게 설계 문서를 내보내 달라고 요청한다.

## 스택

- TypeScript 풀스택, pnpm 모노레포
- web: Vite + React + Tailwind + Zustand (SSR 없음)
- server: Fastify + Socket.IO + Prisma + PostgreSQL. 빌드된 web을 정적 파일로 같이 서빙
- engine: 순수 TypeScript 게임 규칙. shared: Zod 스키마와 이벤트 타입
- 테스트 Vitest, 린트와 포맷 Biome

## 구조

- packages/engine: 네트워크, DB, 시간, 전역 난수에 의존 금지. 입력 상태를 바꾸지 않는 순수 함수
- packages/shared: 이벤트 타입과 Zod 스키마. 타입은 여기서만 만들고 z.infer로 쓴다
- packages/server: 방 관리, 소켓, 타이머, DB 접근
- packages/web: 화면. 상태를 그리기만 하고 규칙 계산은 하지 않는다
- 의존 방향: shared는 engine 타입을 쓰고, server와 web은 engine과 shared를 쓴다

## 규칙

- 서버가 유일한 정답이다. 클라이언트 입력은 항상 Zod로 검증한다.
- 상대의 홀카드는 쇼다운 전에 어떤 소켓에도 보내지 않는다.
- 칩은 항상 정수. 부동소수점 금지.
- 새 규칙을 추가하면 engine 테스트를 먼저 쓴다.
- 작업 단위는 마일스톤 1개. 시작할 때 CLAUDE.md, docs/STATUS.md, 해당 docs/*.md만 읽고, 끝나면 STATUS.md를 갱신한다.
- 파일은 300줄 이하. 큰 파일은 통째로 읽지 말고 grep으로 필요한 부분만 본다.
- 작업 중에는 해당 패키지 테스트만 돌리고, 전체 테스트는 마일스톤 끝에 한 번만 돌린다.
- 출력이 짧은 옵션을 쓴다(--reporter=dot 등). 화면 캡처 반복 검증은 하지 않는다.
- 외부 UI 라이브러리 금지. 카드는 기본으로 CSS와 텍스트로 그리고, packages/web/src/cards의 이미지 세트(앞면·뒷면 따로)를 사용자가 고를 수 있다.

## 명령

- pnpm install
- pnpm --filter <패키지> test (작업 중, dot reporter)
- pnpm -r test (마일스톤 끝에서만)
- pnpm typecheck (tsc --noEmit)
- pnpm lint (biome check)
- pnpm --filter server dev
- pnpm --filter web dev
- pnpm build  (web만 vite build. 나머지는 .ts를 Node로 바로 실행)
- docker compose up -d  (개발용 Postgres, .env.example 참고)
