# 이슈 5. 휴지통을 비운다 — 테스트 시나리오

> GitHub 이슈: #13 / 기준 문서: prd.md, spec-fixed.md

## 시그니처

선언만 기록한다. 구현은 TDD에서 테스트를 먼저 쓴 뒤 작성한다. 신규 파일은 없고 기존 시그니처를 재사용·수정한다.

### src/api/notes.ts (기존, 변경 없음)

```ts
export async function deleteNote(id: string): Promise<void>; // DELETE /notes/:id, 노트별로 재사용
```

### src/context/NotesContext.tsx (수정, 상태)

```ts
interface NotesContextType {
  // ... 기존 멤버 유지
  emptyTrash: () => Promise<void>; // 신규. 휴지통 노트 각각에 DELETE. 성공한 id만 전체 배열에서 제거
}
// emptyTrash 내부 계약
//   호출 시점의 휴지통 노트(trashedNotes) 각각에 api.deleteNote(id)를 Promise.allSettled로 호출
//   fulfilled인 id만 모아 단일 setAllNotes로 제거 (재조회 없음, 일반 노트는 건드리지 않음)
//   하나라도 rejected이면 상태 갱신 후 Error를 throw
//   휴지통이 비어 있으면 DELETE 호출 없이 resolve
```

### src/components/TrashList.tsx (수정, 표현)

```ts
interface TrashListProps {
  notes: Note[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onRestore: (id: string) => void;
  onDelete?: (id: string) => void;
  onEmpty?: () => void; // 신규, 옵셔널(onDelete와 동일 방식). "휴지통 비우기 Confirm 요청"을 의미
  onBack: () => void;
}
// '휴지통 비우기' 버튼 추가: aria-label="휴지통 비우기", 클릭 시 onEmpty?.() 호출
// notes.length === 0 이면 disabled
// 기존 TrashList.test.tsx의 render 호출에는 onEmpty를 추가해야 한다 (Red 단계에서 반영)
```

### src/App.tsx (수정, 조립)

```ts
interface TrashSidebarProps {
  selectedTrashId: string | null;
  onSelect: (id: string) => void;
  onRestored: (id: string) => void;
  onDeleted: (id: string) => void;
  onEmptied: () => void; // 신규. 휴지통 비우기 성공 후 호출
  onBack: () => void;
}
// TrashSidebar: useNotes().emptyTrash + 복구용/영구 삭제용과 별개의 세 번째 useConfirmAction 인스턴스
//   (대상은 null이 아닌 값, 예: true). TrashList의 onEmpty에 request 연결
//   Confirm variant 'error', title '휴지통 비우기', 되돌릴 수 없다는 한국어 본문
//   확인 시 emptyTrash() 후 onEmptied()
//   실패 시 console.error + alert('휴지통 비우기에 실패했습니다'), onEmptied는 호출하지 않음
handleEmptied(): void; // selectedTrashId = null, 사이드바는 휴지통 뷰 유지
// 부분 실패 시: 사라진 노트의 미리보기는 TrashPreview가 trashedNotes에서 못 찾아 비우고, 남은 노트의 미리보기는 유지
```

#### 에러 케이스

- `emptyTrash`: 일부 또는 전체 `deleteNote`가 reject되면 성공한 id만 `notes`/`trashedNotes`에서 제거하고, 실패한 노트는 그대로 둔 채 `Error`를 throw한다. `TrashSidebar`가 `try/catch`에서 `console.error` + `alert`로 알린다.
- `useConfirmAction`(기존): `action`이 reject하면 에러를 전파하고 `pending`을 닫으며, 확인 버튼을 연속으로 눌러도 `action`은 한 번만 호출된다. 재사용만 하고 시그니처는 바꾸지 않는다.

## 테스트 시나리오

### 정상

- [x] E1 `[정상] emptyTrash(Context) — should 휴지통 노트 각각에 DELETE를 호출하고 trashedNotes를 빈 배열로 만듦 when 서버가 모두 성공 응답`
- [x] T1 `[정상] TrashList — should "휴지통 비우기" 버튼을 활성 상태로 표시 when 휴지통 노트가 하나 이상`
- [x] T2 `[정상] TrashList — should onEmpty를 호출 when "휴지통 비우기" 버튼 클릭`
- [x] A1 `[정상] App — should 되돌릴 수 없다는 한국어 안내가 담긴 휴지통 비우기 Confirm을 표시하고 서버 호출은 없음 when "휴지통 비우기" 버튼 클릭`
- [x] A2 `[정상] App — should 서버 호출 없이 Confirm이 닫히고 휴지통 노트가 그대로 남음 when 비우기 Confirm에서 취소 클릭`
- [x] A3 `[정상] App — should 휴지통의 모든 노트에 DELETE를 호출하고 목록이 "휴지통이 비어 있습니다"로 바뀜 when 비우기 Confirm에서 확인 클릭`
- [x] A4 `[정상] App — should 일반 노트가 그대로 남아 있음 when 휴지통을 비우고 "목록으로 돌아가기" 클릭`
- [x] A5 `[정상] App — should 휴지통 뷰가 유지되고 미리보기가 안내 문구로 비워짐 when 휴지통 항목을 미리보기 중 비우기를 확인`

### 경계

- [x] E2 `[경계] emptyTrash(Context) — should 일반 노트를 그대로 둠 when 휴지통과 일반 노트가 섞여 있는 상태에서 호출`
- [x] E3 `[경계] emptyTrash(Context) — should DELETE를 호출하지 않고 resolve when 휴지통이 비어 있음`
- [x] T3 `[경계] TrashList — should "휴지통 비우기" 버튼이 disabled when 휴지통 노트가 없음`
- [x] T4 `[경계] TrashList — should 오류 없이 렌더링되고 클릭해도 동작 없음 when onEmpty가 없음`
- [x] A6 `[경계] App — should 각 노트의 DELETE를 한 번씩만 호출 when 비우기 Confirm의 확인을 연속으로 두 번 클릭`

### 예외

- [x] E4 `[예외] emptyTrash(Context) — should reject하고 성공한 노트만 제거하며 실패한 노트는 trashedNotes에 남김 when 일부 DELETE가 !res.ok 응답`
- [x] E5 `[예외] emptyTrash(Context) — should reject하고 어떤 노트도 제거하지 않음 when 모든 DELETE가 실패`
- [x] A7 `[예외] App — should alert("휴지통 비우기에 실패했습니다")로 알리고 성공한 노트만 목록에서 사라지며 실패한 노트는 휴지통에 남음 when 일부 DELETE가 실패`
- [x] A8 `[예외] App — should 휴지통 뷰에 머물고 실패한 노트의 미리보기가 유지됨 when 일부 DELETE가 실패하고 실패한 노트를 미리보기 중`

## AC 커버리지

| AC                                                                                           | 시나리오    |
| -------------------------------------------------------------------------------------------- | ----------- |
| 1. 휴지통에 노트가 있을 때 '휴지통 비우기' → 영구 삭제 안내 `Confirm`이 나타남               | T1, T2, A1  |
| 2. 비우기 `Confirm`에서 취소 → 서버 호출 없이 닫히고 휴지통은 그대로                         | A2          |
| 3. 확인 → 모든 노트에 `DELETE` 호출, 목록이 빈 상태 문구로 바뀜                              | E1, A3      |
| 4. 휴지통이 비어 있으면 '휴지통 비우기' 버튼이 비활성화됨                                    | T3, E3 (\*) |
| 5. 비우기 후 일반 목록으로 돌아가도 일반 노트는 그대로 남음                                  | E2, A4      |
| 6. 일부 `DELETE` 실패 → `alert`로 실패 알림, 성공한 노트만 제거, 실패한 노트는 휴지통에 남음 | E4, E5, A7  |
| 7. 미리보기 중 비우기 확인 → 휴지통 뷰 유지, 미리보기가 비워짐                               | A5          |
| 8. 비우기 확인을 연속 두 번 클릭 → 각 노트의 `DELETE`는 한 번씩만 호출                       | A6          |
| 9. 일부 실패 → 사이드바는 휴지통 뷰에 머물고 실패한 노트의 미리보기는 유지                   | A8          |

(\*) AC 4는 "비활성화되거나 보이지 않는다" 중 비활성화로 고정했다. E3는 Context 수준의 보호 계약이다.

AC 밖 시나리오: T4(`onEmpty` 옵셔널 계약), E2(일반 노트 불변 계약은 AC 5의 Context 대응).
