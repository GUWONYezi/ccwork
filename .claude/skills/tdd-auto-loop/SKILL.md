---
name: tdd-auto-loop
description: 이슈 하나를 사용자 승인 없이 끝까지 자동 주행하는 TDD 오케스트레이션 스킬. 사전 점검(AC·clean·브랜치 분기·이전 완료 이슈 영향 점검) 후 시나리오 → 시그니처 → Red → Green → AC 검증 → Refactor → Security → PR 8단계를 단계마다 subagent로 격리 실행하고, 정해진 JSON schema로만 결과를 받는다. STOP 조건을 만나면 이슈에 코멘트를 남기고 사람에게 묻지 않고 종료한다. 사용자가 "/tdd-auto-loop 3", "/tdd-auto-loop trash 3", "tdd 자동 주행", "TDD 자동으로 끝까지", "승인 없이 TDD 돌려줘"를 언급하면 반드시 이 스킬을 사용한다. 승인 게이트가 있는 대화형 흐름은 /tdd-loop를 쓴다.
---

# tdd-auto-loop

`/tdd-loop`의 자동주행판. 같은 단계 순서를 쓰되 **승인 게이트 없이** 완주하고, 모호하면 추측하지 않고 STOP한다.

> CLAUDE.md의 "자동으로 다음 단계로 넘어가지 말 것"은 `/tdd-loop`용이다. 이 스킬은 사용자가 자동주행을 명시적으로 요청한 예외 경로다.

## 입력

- `$ARGUMENTS` = `[기능] {N}` (예: `/tdd-auto-loop trash 3`). 기능 생략 시 `tag`. 이하 `{feature} {N}`.
- 인자가 없거나 `{N}`이 숫자가 아니면 시작하지 않고 STOP(`bad_args`).
- 문서 번호 `{N}`은 GitHub 이슈 제목의 `Tag [N]`이고 GitHub 이슈 번호 `{G}`와 다르다.
- `gh`가 PATH에 없으면 `C:\Program Files\GitHub CLI\gh.exe`를 전체 경로로 호출한다.

## 단계 (0단계 + 8단계)

| #   | 단계명    | 실행 주체                                                          | 사용 스킬/에이전트  |
| --- | --------- | ------------------------------------------------------------------ | ------------------- |
| 0   | preflight | 메인(git/gh 읽기+브랜치 생성) → subagent 2개(영향 점검, 문서 검사) | -                   |
| 1   | scenarios | subagent(general-purpose)                                          | /test-scenarios     |
| 2   | signature | subagent(general-purpose)                                          | /tdd-signature      |
| 3   | red       | subagent(general-purpose)                                          | /tdd-red            |
| 4   | green     | subagent(general-purpose), 내부 최대 5회                           | /tdd-green          |
| 5   | ac_verify | subagent(**ac-verifier**)                                          | -                   |
| 6   | refactor  | subagent(general-purpose)                                          | /tdd-refactor       |
| 7   | security  | subagent(general-purpose)                                          | /tdd-security       |
| 8   | pr        | subagent(general-purpose)                                          | commit + /create-pr |

## 격리 원칙

- 메인은 **소스/테스트 코드 본문을 읽지 않는다.** 읽는 것은 subagent JSON과 `git`/`gh` 출력뿐이다.
- 각 단계는 Agent 도구로 새 subagent를 띄운다(재사용 금지).
- **Green을 한 subagent와 AC 검증 subagent는 반드시 다른 인스턴스**다. ac-verifier 프롬프트에는 기능, 번호, 문서 경로만 넘기고 Green 과정/의도는 넘기지 않는다.
- **영향 점검으로 문서를 수정한 subagent와 문서 검사 subagent도 서로 다른 인스턴스**다.
- subagent는 종료 시 JSON 한 블록만 반환한다.

## 자율 모드 강제 문구 (모든 subagent 프롬프트 끝에 그대로 붙인다)

```
[자율 모드]
- 하위 스킬의 사용자 승인 게이트("진행할까요?", 목록 승인 등)는 스스로 통과한다. 사용자에게 묻지 마라.
- 판단이 모호하면 추측하지 말고 STOP: {"stage":"...","status":"STOP","reason":"..."} 를 반환하라.
- 응답은 아래 schema의 JSON 코드블록 하나만. 그 외 텍스트 금지.
```

하위 스킬의 "절대 하지 않는 것"(테스트 수정, `--no-verify`, `npm audit fix --force`, 범위 밖 수정 등)은 자율 모드에서도 그대로 적용된다.

## 진행 표시 (본 세션 출력)

- 단계 종료마다 한 줄만: `[scenarios] OK` / `[green] STOP(green_failed)`
- 완주 시 마지막에 단계별 JSON 요약 표 + PR URL.

## 검증 / 재시도

- 반환값이 JSON이 아니거나 schema 키/타입이 어긋나면 **위반**. **모든 단계**는 같은 프롬프트로 **1회만** 재시도하고, 또 위반이면 STOP(`schema_violation`).
- 단계 실패(`status=STOP`)는 재시도하지 않는다. Green의 "최대 5회"는 `/tdd-green` **내부 피드백 루프**이며(실패 테스트를 하나씩 통과시키는 최대 5회) 메인이 바깥에서 다시 돌리지 않는다. 내부 5회 후에도 실패하면 Green은 STOP(`green_failed`).

## 0단계 preflight

### 0-A. 메인이 직접 (읽기 전용 + 브랜치 생성). 하나라도 어긋나면 STOP.

1. **AC 존재**: `gh issue list --state all --limit 100 --json number,title`로 `{기능} [N]` 이슈를 찾아 `{G}` 확정, `gh issue view {G}` 본문에 AC가 있는지 확인. 없음/중복/AC 없음 → STOP(`no_ac`).
2. **git status clean (`db.json`만 예외)**: `git status --short`에서 **`db.json`을 제외한** 항목이 비어 있어야 한다. `db.json`은 json-server가 런타임에 직접 수정하는 파일이라 수정 상태(` M db.json`)를 허용한다. 그 외 파일이 변경/추가돼 있으면 STOP(`dirty_tree`, 변경 파일 나열).
   - `db.json`이 수정돼 있으면 `git hash-object db.json` 값을 **시작 기준**으로 기록한다. 이후 단계의 `db_json_touched`는 "subagent가 이 기준 대비 `db.json`을 바꿨는가"를 뜻한다(원래 수정돼 있던 것은 해당하지 않음). 수정돼 있지 않으면 기준은 `HEAD`의 `db.json`이다.
   - `db.json`은 어떤 단계에서도 커밋·스테이징하지 않는다(8단계에서 제외). 되돌리거나 덮어쓰지도 않는다.
3. **base 브랜치**: 현재 브랜치가 `feature/<spec>`(= `feature/{feature}`)이어야 한다. 아니면 STOP(`wrong_base`). 선행 이슈 의존성이 있으면 base에 머지돼 있어야 하며 확인 불가하면 STOP.
4. **작업 브랜치 분기**: `git switch -c feature/{feature}-{slug} feature/{feature}`. `{slug}`는 이슈 제목에서 규칙적으로 도출한 영문 kebab-case(모호하면 STOP `slug_ambiguous`). 이미 있으면 STOP(`branch_exists`). 이 이름을 8단계에서 재사용한다.

### 0-B. 이전 완료 이슈 영향 점검 (subagent, general-purpose)

- 읽기: `gh issue list --state closed --limit 100 --json number,title,closedAt`, 현재 기능 문서의 최초 커밋일(`git log --diff-filter=A --format=%cs -- docs/features/{feature}/prd.md`) 이후에 닫힌 이슈 우선, 해당 이슈 본문과 `docs/features/*/issue-*.md`, 머지된 PR 변경 파일(`gh pr list --state merged --json number,title,files`).
- 판정 기준: 데이터 모델 변경(예: `Note` 필드), 공용 컴포넌트/Context/API 변경과의 겹침, UI 규칙(문구·`aria-label`·디자인 시스템), 현재 문서의 누락.
- **영향이 있으면** 이 subagent가 아래 세 곳을 수정한다.
  1. `docs/features/{feature}/issues.md`
  2. `docs/features/{feature}/issue-{N}.md` (이미 있다면. 없으면 건너뛰고 `impact_items`를 반환해 1단계에 전달)
  3. **GitHub 이슈 본문**: 먼저 `gh issue view {G} --json body`로 원본을 읽어 `gh issue comment {G}`로 "영향 점검 전 원본 본문 백업"을 남긴 뒤, `gh issue edit {G} --body-file`로 수정한다. 기존 AC는 유지하고 영향 항목만 추가한다.
  - 수정 범위는 위 세 곳뿐이며 `spec-fixed.md`와 소스는 수정하지 않는다(`spec-fixed.md`가 틀려 보이면 `spec_mismatch`로 보고만 한다).
  - 세 곳의 추가 항목은 서로 일치해야 한다. 이슈 코멘트/본문에 비밀값을 넣지 않는다.
- schema:

```json
{
  "stage": "impact",
  "status": "OK",
  "checked": [
    { "issue": 9, "title": "Trash [1]", "related_change": "deletedAt 필드", "impact": "없음" }
  ],
  "impacted": false,
  "docs_modified": [],
  "github_issue_modified": false,
  "impact_items": [],
  "spec_mismatch": []
}
```

### 0-C. 영향 점검 수정 내용 검사 (다른 subagent, general-purpose) — `docs_modified`가 비어 있지 않거나 `github_issue_modified=true`일 때만

- `git diff -- docs/features/{feature}/`와 `gh issue view {G}`(본문) + 백업 코멘트로 0-B의 수정을 검사한다: (a) 영향 점검 근거와 수정 내용이 일치하는가, (b) `issues.md`, `issue-{N}.md`, **GitHub 이슈 본문** 사이 용어·AC가 서로 일치하는가, (c) 기존 AC를 삭제/약화하지 않았는가(원본 백업 코멘트와 비교), (d) 허용 범위 밖 파일을 건드리지 않았는가, (e) CLAUDE.md 규칙(한국어 UI 문구, 컴포넌트 분리 원칙)과 충돌하지 않는가. 수정은 하지 않고 판정만 한다.
- schema:

```json
{
  "stage": "impact_verify",
  "status": "OK",
  "passed": true,
  "findings": [],
  "files_checked": ["docs/features/trash/issues.md"],
  "github_issue_checked": true
}
```

- `passed=false` → STOP(`impact_doc_invalid`). 메인이 문서나 GitHub 본문을 고치지 않는다(원본은 백업 코멘트에 있으므로 사람이 복구 가능).

## 단계별 JSON schema (예시값 그대로, 키 변형 금지)

```jsonc
// 1 scenarios — 프롬프트에 0-B의 impact_items를 전달해 시나리오·AC 커버리지에 포함시킨다
{"stage":"scenarios","status":"OK","doc":"docs/features/trash/issue-3.md","signature_files":["src/utils/x.ts"],"scenario_count":8,"ac_uncovered":[]}
// 2 signature
{"stage":"signature","status":"OK","created":["src/utils/x.ts"],"skipped":[],"test_files_touched":false}
// 3 red
{"stage":"red","status":"OK","test_files":["src/utils/x.test.ts"],"test_count":8,"scenario_count":8,"failed":7,"passed":1,"regression_tests":[{"id":"D1","file":"src/utils/x.test.ts","reason":"기존 deleteNote가 이미 충족"}],"src_touched":false}
// 4 green — 내부 피드백 루프 최대 5회
{"stage":"green","status":"OK","files":["src/utils/x.ts"],"tests_passed":8,"tests_total":8,"full_passed":true,"test_files_touched":false,"db_json_touched":false}
// 5 ac_verify — 프롬프트: 기능/번호/문서 경로만 전달, 파일 수정 금지 (AC는 갱신된 GitHub 이슈 본문 기준)
{"stage":"ac_verify","status":"OK","ac_passed":true,"results":[{"ac":1,"verdict":"✅","evidence":"src/utils/x.ts:12"}],"manual_check":[],"suggested_scenarios":[]}
// 6 refactor
{"stage":"refactor","status":"OK","applied":2,"rolled_back":0,"tests_passed":true,"test_files_touched":false}
// 7 security
{"stage":"security","status":"OK","tsc_errors":0,"audit":{"critical":0,"high":0,"moderate":1,"low":0},"secrets_exposed":0,"fixed":[],"severity_max":"moderate"}
// 8 pr
{"stage":"pr","status":"OK","commit":"abc1234","commit_message":"feat: 휴지통 영구 삭제 (Trash [3])","commitlint_passed":true,"e2e_passed":true,"pr_url":"https://github.com/o/r/pull/27","base":"feature/trash","head":"feature/trash-purge","closes":"#27"}
```

STOP 공통 형식: `{"stage":"green","status":"STOP","reason":"..."}`

### 3단계 red: 회귀 테스트 판정

Red의 원칙은 "새 동작을 검증하는 테스트가 구현 전에 실패한다"이다. 그런데 이슈가 **기존 구현을 재사용**하는 경우(예: Trash [4]의 `deleteNote`) 일부 시나리오는 구현 없이도 통과한다. red subagent는 통과한 테스트마다 아래 기준으로 **회귀 테스트인지 판단**한다.

- **회귀 테스트(허용)**: 통과 원인이 이번 이슈 이전부터 있던 구현(기존 함수/Context/API)이 시나리오 동작을 이미 충족하기 때문이고, 이번 이슈의 signature stub(`throw new Error('not implemented')`)과 무관하다. 이 동작을 앞으로도 유지하는지 지키는 의미가 있다.
- **회귀 아님(STOP)**: 통과 원인이 단언이 약하거나 틀려서(항상 참, mock이 결과를 그대로 반환, 호출 여부만 확인하는 등) 새 동작을 검증하지 못하는 경우. 이 경우는 테스트 결함이므로 STOP(`red_invalid_test`).

회귀 테스트로 판정하면:

1. 해당 `it` 위에 `// 회귀 테스트: {통과 사유}` 주석을 단다(테스트 로직은 바꾸지 않는다).
2. `regression_tests`에 `{id, file, reason}`을 넣고 `passed`는 그 건수와 같아야 한다.
3. 통과 상태 그대로 둔다(억지로 실패시키지 않는다). 5단계 ac-verifier가 회귀 테스트를 AC 근거로 평가할 수 있도록 `issue-{N}.md`의 해당 시나리오 옆에 `(회귀)` 표시를 덧붙인다.
4. STOP하지 않고 4단계 green으로 진행한다. 메인은 `regression_tests`를 최종 보고에 그대로 남긴다.

## STOP 조건

| 단계          | STOP 조건                                                                                                                                                  |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| preflight 0-A | AC 없음, dirty tree(`db.json` 제외), base 불일치, 브랜치 분기 실패, 인자 오류                                                                              |
| 0-B / 0-C     | 점검 불가, 백업 코멘트 실패(백업 전에는 GitHub 본문 수정 금지), `passed=false`                                                                             |
| scenarios     | 이슈 못 찾음/중복, `ac_uncovered` 비어있지 않음                                                                                                            |
| signature     | `test_files_touched=true`                                                                                                                                  |
| red           | **회귀 테스트가 아닌** 통과 테스트 존재(`passed ≠ regression_tests 건수`), `failed + passed ≠ test_count`, `test_count≠scenario_count`, `src_touched=true` |
| green         | 내부 5회 후 실패, collect 실패(모듈 없음), `test_files_touched` 또는 `db_json_touched`가 true                                                              |
| ac_verify     | **`ac_passed=false`** (⚠️/❌ 하나라도). 메인이 갭을 고치지 않는다                                                                                          |
| refactor      | 롤백 불가, `test_files_touched=true`                                                                                                                       |
| security      | **severity_max가 high 이상**(audit high/critical, `secrets_exposed>0`, 남은 tsc 오류)                                                                      |
| pr            | commitlint/훅 실패, `port_conflict`, E2E 실패, push/PR 생성 실패                                                                                           |
| 공통          | schema 위반 재시도 후에도 위반                                                                                                                             |

## STOP 처리 (순서 고정)

1. 메인 로그: `[{단계}] STOP({사유})`
2. `gh issue comment {G} --body`: 단계, 사유, 직전 JSON, 브랜치/HEAD, 재개 방법(어느 단계부터 수동 실행할지). 비밀값·토큰 금지.
3. **루프 종료.** 사람에게 선택지를 묻거나 다음 단계로 진행하지 않는다. 브랜치/변경분은 롤백하지 않고 둔다. (0-A에서 `{G}`가 확정되기 전의 STOP은 메인 로그만 남긴다.)

## 8단계 PR

1. **commit** (subagent): 변경 파일을 **이름으로 지정**해 `git add`(`-A`/`.` 금지, `db.json` 제외). 메시지 `type: 제목`(type ∈ feat/fix/docs/chore/test/refactor/style/ci), 제목 50자 이하, 본문 10자 이상 + 이슈 번호, 시스템 알림의 attribution 줄을 말미에 붙인다. 영향 점검으로 수정한 문서도 포함한다. 훅/commitlint 실패 시 직접 고치거나 `--no-verify` 하지 않고 파일·오류만 보고하며 STOP(`commitlint_failed`).
2. **개발 서버 중지**: E2E 전에 3001/5173을 LISTEN하는 프로세스를 조회한다(`Get-NetTCPConnection`). 명령줄이 이 저장소의 `vite`/`json-server`로 확인되면 해당 PID만 종료하고, 확인되지 않는 프로세스면 건드리지 않고 STOP(`port_conflict`, PID·명령줄 포함).
3. **PR**: `Skill`로 `create-pr`을 자율 모드로 실행한다. `--base feature/{feature}`(= `feature/<spec>`), body에 **`Closes #{G}`** 포함, 말미에 `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. E2E는 기존 `e2e/*.spec.ts`만 실행(이슈마다 새 E2E 추가 금지, 기능 완료 후 `/e2e-write`). E2E 실패 시 PR을 만들지 않고 STOP(`e2e_failed`).

- 이 스킬은 **PR 생성까지**만 한다. merge와 이슈 클로즈는 하지 않는다(머지 시 `Closes`로 자동 클로즈). 서버는 재기동하지 않으며, 완주 보고에 "개발 서버를 중지했음"을 적는다.
