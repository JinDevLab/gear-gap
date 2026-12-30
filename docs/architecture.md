# 구조

서버 코드가 없는 정적 사이트다. Vite가 `dist/`로 빌드하고, GitHub Pages가 정적 파일로 내보낸다. 주소가 `/gear-gap/` 아래에 있으므로 사이트 안의 링크와 파일 경로는 상대 경로로 쓴다.

## 파일

- `index.html`: 첫 화면과 연습 화면의 뼈대, Referer 설정, 글꼴(Google Fonts)
- `src/main.ts`: 링크 입력과 화면 전환. 주소가 `/?v=영상ID`면 연습 화면을 연다.
- `src/practice.ts`: 연습 화면. 재생 위치 확인, 영역 반복, 입력 처리, 화면 갱신
- `src/bookmark-panel.ts`: 왼쪽 북마크 목록, 첫 화면의 북마크, 연습 화면 헤더의 제목·채널·썸네일
- `src/backup.ts`: 기록을 파일 내용으로 만들고, 불러온 파일을 지금 기록과 합치고 되돌린다.
- `src/backup-panel.ts`: 내보내기와 불러오기 버튼, 결과 안내
- `src/bookmarks.ts`: 북마크 추가, 이름 바꾸기, 지우기, 정렬, 저장
- `src/youtube-player.ts`: 유튜브 IFrame Player API를 불러오고 오류 코드를 안내 문구로 바꾼다.
- `src/marker.ts`: 마커와 영역 계산, 끝점 통과 판정
- `src/rate-sync.ts`: 빠르게 바꾼 속도가 유튜브의 늦은 알림 때문에 되돌아가지 않게 맞추고, 재생 전에 보낸 속도는 재생이 시작될 때 다시 적용한다.
- `src/tab-audio.ts`: 탭 공유를 요청하고 소리 크기를 읽는다. 공유 상태는 곡을 바꿔도 이어진다. 녹음하지 않는다.
- `src/waveform.ts`: 들은 소리를 칸에 담고, 다 들었는지 판정하고, 막대 높이로 바꾼다.
- `src/scale.ts`: 막대 너비에 맞는 시간 눈금
- `src/rate.ts`: 5% 단위 속도 계산
- `src/knob.ts`: 손잡이의 값 계산과 끌기·휠·키보드 입력
- `src/storage.ts`: 브라우저 저장
- `src/youtube-url.ts`, `src/time.ts`: 링크 해석, 시간 표기
- `src/style.css`: 스타일. 조작부는 창이 아니라 자기 너비에 맞춰 바뀐다(컨테이너 쿼리).
- `src/images/`: GPT로 만든 장비 더미, 손잡이, 발판 스위치 그림
- `design/mockup.html`: 처음 확정한 화면 시안. 이후 바뀐 부분은 반영하지 않는다. 사이트에 포함되지 않는다.
- `public/favicon.svg`: 탭 아이콘. 로고와 같은 배치지만 16px에서 읽히게 따로 그렸다. 화면의 로고는 `index.html`의 `#logo`다.
- `.github/workflows/deploy.yml`: `v` 태그를 올리면 검사하고 배포한다.
- `.github/workflows/ci.yml`: `claude/` 브랜치를 올리면 `npm run check`를 돌린다.

`practice.ts`, `bookmark-panel.ts`, `backup-panel.ts`, `main.ts`, `youtube-player.ts`, `tab-audio.ts`를 뺀 모듈은 화면과 플레이어를 모르는 순수 계산이고, 같은 이름의 `.test.ts`가 있다.

## 반복이 도는 방식

`practice.ts`가 0.05초마다 `getCurrentTime`을 읽고, `crossedEnd`가 끝점 통과로 판정하면 `seekTo`로 시작점에 돌아간다. 이동 직후 0.4초는 플레이어가 옛 위치를 알려줄 수 있어 판정을 쉰다. 영역 끝이 영상 끝이면 재생 종료 이벤트로도 돌아간다.

## 파형이 채워지는 방식

연습 화면이 재생 중에 0.015초마다 소리 크기를 읽어 음량으로 나누고, 영상을 최대 1000칸으로 나눈 자리에 칸마다 평균을 담는다. 1초마다 `localStorage`에 저장하고 막대를 다시 그린다. 건너뛴 직후 0.3초는 앞의 소리가 섞여 버린다. 1초보다 긴 빈칸이 없으면 완성으로 보고 더 읽지 않는다.

## 저장 형식

`localStorage`에 JSON으로 저장한다. 읽을 때 형식이 맞지 않는 마커는 버린다.

- `gear-gap:video:<영상 ID>`: `{ markers: [{ id, time, name }], currentId, loop, rate }`. 마커 전에 쓰던 `sections` 형식은 읽을 때 마커로 바꾼다.
- `gear-gap:waveform:<영상 ID>`: `{ version, duration, levels, complete }`. 소리를 재는 방식이 바뀌면 `version`을 올리고 예전 파형은 버린다.
- `gear-gap:bookmarks`: `[{ videoId, title }]`. 추가한 순서로 저장하고, 제목순은 보여줄 때만 정렬한다.
- `gear-gap:trash`: `[{ videoId, title, index }]`. 지운 북마크다. `index`는 지우기 전 자리다.
- `gear-gap:bookmark-view`: `{ sort, folded }`. `sort`는 `added`나 `title`이다.
- `gear-gap:volume`: `{ level, muted }`
