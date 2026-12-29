# 구조

서버 코드가 없는 정적 사이트다. Vite가 `dist/`로 빌드하고, Cloudflare Workers가 정적 파일로 내보낸다.

## 파일

- `index.html`: 첫 화면과 연습 화면의 뼈대, Referer 설정, 글꼴(Google Fonts)
- `src/main.ts`: 링크 입력과 화면 전환. 주소가 `/?v=영상ID`면 연습 화면을 연다.
- `src/practice.ts`: 연습 화면. 재생 위치 확인, 영역 반복, 입력 처리, 화면 갱신
- `src/bookmark-panel.ts`: 왼쪽 북마크 목록, 첫 화면의 북마크, 연습 화면 제목
- `src/bookmarks.ts`: 북마크 추가, 이름 바꾸기, 지우기, 저장
- `src/youtube-player.ts`: 유튜브 IFrame Player API를 불러오고 오류 코드를 안내 문구로 바꾼다.
- `src/marker.ts`: 마커와 영역 계산, 끝점 통과 판정
- `src/rate-sync.ts`: 빠르게 바꾼 속도가 유튜브의 늦은 알림 때문에 되돌아가지 않게 맞춘다.
- `src/scan.ts`: 파형 따는 창. 주소가 `/?scan=영상ID`면 열린다.
- `src/scan-window.ts`: 연습 화면에서 파형 창을 열거나 곡을 이어 넣는다.
- `src/tab-audio.ts`: 탭 공유로 소리 크기를 읽는다. 녹음하지 않는다.
- `src/waveform.ts`: 파형을 담고 막대 개수에 맞춰 묶는다.
- `src/scale.ts`: 막대 너비에 맞는 시간 눈금
- `src/rate.ts`: 5% 단위 속도 계산
- `src/storage.ts`: 브라우저 저장
- `src/youtube-url.ts`, `src/time.ts`: 링크 해석, 시간 표기
- `src/style.css`: 스타일
- `design/mockup.html`: 처음 확정한 화면 시안. 이후 바뀐 부분은 반영하지 않는다. 사이트에 포함되지 않는다.
- `wrangler.jsonc`: 배포 설정
- `.github/workflows/ci.yml`: `claude/` 브랜치를 올리면 `npm run check`를 돌린다.

`practice.ts`, `bookmark-panel.ts`, `main.ts`, `youtube-player.ts`, `scan.ts`, `scan-window.ts`, `tab-audio.ts`를 뺀 모듈은 화면과 플레이어를 모르는 순수 계산이고, 같은 이름의 `.test.ts`가 있다.

## 반복이 도는 방식

`practice.ts`가 0.05초마다 `getCurrentTime`을 읽고, `crossedEnd`가 끝점 통과로 판정하면 `seekTo`로 시작점에 돌아간다. 이동 직후 0.4초는 플레이어가 옛 위치를 알려줄 수 있어 판정을 쉰다. 영역 끝이 영상 끝이면 재생 종료 이벤트로도 돌아간다.

## 파형이 채워지는 방식

파형 창이 0.015초마다 소리 크기를 읽어 영상을 최대 1000칸으로 나눈 자리에 담고, 1초마다 `localStorage`에 저장한다. 연습 화면은 `storage` 이벤트로 받아 막대를 다시 그린다. 곡을 이어 넣을 때는 `BroadcastChannel`을 쓴다.

## 저장 형식

`localStorage`에 JSON으로 저장한다. 읽을 때 형식이 맞지 않는 마커는 버린다.

- `gear-gap:video:<영상 ID>`: `{ markers: [{ id, time, name, rate }], currentId, loop, rate }`. 마커 전에 쓰던 `sections` 형식은 읽을 때 마커로 바꾼다.
- `gear-gap:waveform:<영상 ID>`: `{ duration, levels, complete, skipped }`
- `gear-gap:bookmarks`: `[{ videoId, title }]`
- `gear-gap:volume`: `{ level, muted }`
