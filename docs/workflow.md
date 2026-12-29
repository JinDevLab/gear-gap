# 작업 규칙

합치기, 버전, 릴리스 절차를 정한다.

## `main`에 합치기

1. `git fetch origin` 후 `git rebase origin/main`으로 최신 `main` 위에 올린다. 충돌이 나면 양쪽 변경을 합치고, 판단이 어려우면 멈추고 묻는다.
2. `npm run check`를 돌려 통과를 확인하고 `git push -u origin HEAD`로 브랜치를 올린다. rebase로 커밋이 바뀌었으면 `--force-with-lease`를 쓴다.
3. 승인을 받은 뒤 `git push origin HEAD:main`으로 합친다. fast-forward만 받아들여지며, 거부되면 1번부터 다시 한다.
4. 원격과 로컬 브랜치를 지운다.

아직 `main`에 들어가지 않은 자기 작업 브랜치에만 rebase와 `--force-with-lease`를 쓴다.

## 버전

`package.json`의 버전이 기준이고 `MAJOR.MINOR.PATCH`를 쓴다. 마지막 태그 이후의 변경 중 가장 큰 기준에 맞춰 한 자리만 올린다.

| 자리 | 기준 |
|---|---|
| PATCH | 버그 수정, 작은 문구 조정 |
| MINOR | 새 기능, 동작 변경, 저장 형식 변경 |
| MAJOR | 구조나 방향이 크게 바뀔 때 (소유자가 결정) |

- 문서, 테스트, CI만 바뀌면 올리지 않는다.
- 배포된 번호는 다시 쓰지 않고, 배포된 태그를 지우거나 옮기지 않는다.

## 릴리스

소유자가 요청할 때만 한다.

1. 작업 브랜치에서 버전을 올리고 커밋한다.
2. 위 절차로 `main`에 합친다.
3. `git switch main`과 `git pull --ff-only`로 로컬 `main`을 갱신한다. 합치기의 `git push origin HEAD:main`은 로컬 `main`을 움직이지 않는다. 태그를 붙이기 전에 `package.json`의 버전이 릴리스할 번호인지 확인한다.
4. `git tag v<버전>`과 `git push origin v<버전>`으로 태그를 올린다. `.github/workflows/deploy.yml`이 검사하고 배포한다.
5. 배포가 끝나면 https://jindevlab.github.io/gear-gap/ 에서 확인한다.
6. 실제 배포 결과와 미확인 항목을 `docs/todo.md`에 남긴다.

실패하면 뒤 단계를 진행하지 않고 원인을 고친다.

## 배포 후 문제가 생겼을 때

- 문제 커밋을 `git revert`하고 다음 번호로 릴리스한다.
- 저장 형식을 바꾼 릴리스는 되돌리지 않고, 새 형식을 읽도록 고친 수정 릴리스를 낸다.
- 급하면 `gh workflow run deploy.yml --ref v<이전 버전>`으로 이전 버전을 다시 배포한다. 사용자 브라우저에 저장된 기록은 되돌아가지 않는다.
