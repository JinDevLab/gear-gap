# 구조

서버 코드가 없는 정적 사이트다. Vite가 `dist/`로 빌드하고, Cloudflare Workers가 정적 파일로 내보낸다.

- `index.html`: 페이지 뼈대와 Referer 설정
- `src/main.ts`: 시작점
- `src/style.css`: 스타일
- `wrangler.jsonc`: 배포 설정
- `.github/workflows/ci.yml`: `claude/` 브랜치를 올리면 `npm run check`를 돌린다.
