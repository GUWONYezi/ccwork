# 이슈 4. 휴지통 노트를 영구 삭제한다 — 테스트 시나리오

> GitHub 이슈: #12 / 기준 문서: prd.md, spec-fixed.md

## 시그니처

선언만 기록한다. 구현은 TDD에서 테스트를 먼저 쓴 뒤 작성한다. 신규 파일은 없고 기존 시그니처를 재사용·수정한다.

### src/api/notes.ts (기존, 변경 없음)

```ts
export async function deleteNote(id: string): Promise<void>; // DELETE /notes/:id, 영구 삭제 의미로 고정
```

### src/context/NotesContext.tsx (기존, 변경 없음, 상태)

```ts
interface NotesContextType {
  // ... 기존 멤버 유지
  deleteNote: (id: string) => Promise<void>; // 영구 삭제 의미로 사용. 전체 배열에서 제거
}
```

### src/components/TrashList.tsx (수정, 표현)

```ts
interface TrashListProps {
  notes: Note[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onRestore: (id: string) => void;
  onDelete: (id: string) => void; // 신규. "영구 삭제 Confirm 요청"을 의미
  onBack: () => void;
}
// 각 항목에 '영구 삭제' 버튼. 클릭이 항목 선택(onSelect)으로 번지지 않는다 (stopPropagation)
// 버튼 aria-label: `${제목 또는 '(제목 없음)'} 영구 삭제`
// 기존 TrashList.test.tsx의 render 호출에는 onDelete를 추가해야 한다 (Red 단계에서 반영)
```

### src/App.tsx (수정, 조립)

```ts
interface TrashSidebarProps {
  selectedTrashId: string | null;
  onSelect: (id: string) => void;
  onRestored: (id: string) => void;
  onDeleted: (id: string) => void; // 신규. 영구 삭제 성공 후 호출
  onBack: () => void;
}
// TrashSidebar: useNotes().deleteNote + 복구용과 별개의 useConfirmAction<string>로 영구 삭제 Confirm을 직접 렌더링
//   Confirm title '영구 삭제', 되돌릴 수 없다는 한국어 본문, 확인 시 deleteNote(id) 후 onDeleted(id)
//   실패 시 console.error + alert('영구 삭제에 실패했습니다')
handleDeleted(id: string): void; // id === selectedTrashId 이면 selectedTrashId = null, 사이드바는 휴지통 뷰 유지
```

#### 에러 케이스

- `deleteNote`: DELETE 응답 `!res.ok`이면 `api.deleteNote`가 `Error('Failed to delete note')`를 던지고, Context는 로컬 상태를 바꾸지 않고 reject로 전파한다. `TrashSidebar`가 `try/catch`에서 `alert`로 알린다.
- `useConfirmAction`(기존): `action`이 reject하면 에러를 전파하고 `pending`을 닫으며, 확인 버튼을 연속으로 눌러도 `action`은 한 번만 호출된다. 재사용만 하고 시그니처는 바꾸지 않는다.

## 테스트 시나리오

### 정상

- [x] D1 `[정상] deleteNote(Context) — should 해당 노트를 trashedNotes와 notes에서 제거 when 서버가 성공 응답` (회귀)
- [x] T1 `[정상] TrashList — should 각 항목에 "{제목} 영구 삭제" 버튼을 표시 when 휴지통 노트가 여러 개`
- [x] T2 `[정상] TrashList — should onDelete를 해당 id로 호출 when 항목의 영구 삭제 버튼 클릭`
- [x] A1 `[정상] App — should 되돌릴 수 없다는 한국어 안내가 담긴 영구 삭제 Confirm을 표시하고 서버 호출은 없음 when 항목의 영구 삭제 버튼 클릭`
- [x] A2 `[정상] App — should 서버 호출 없이 Confirm이 닫히고 노트가 휴지통에 남음 when 영구 삭제 Confirm에서 취소 클릭`
- [x] A3 `[정상] App — should DELETE /notes/:id를 해당 id로 호출하고 휴지통 목록에서 노트가 사라짐 when 영구 삭제 Confirm에서 확인 클릭`
- [x] A4 `[정상] App — should 영구 삭제한 노트가 일반 목록에도 나타나지 않음 when 영구 삭제 후 "목록으로 돌아가기" 클릭`
- [x] A5 `[정상] App — should 미리보기가 안내 문구로 비워지고 사이드바는 휴지통 뷰에 머묾 when 미리보기 중인 노트를 영구 삭제`

### 경계

- [x] D2 `[경계] deleteNote(Context) — should 다른 휴지통 노트와 일반 노트를 그대로 둠 when 휴지통 노트 하나만 영구 삭제` (회귀)
- [x] T3 `[경계] TrashList — should onSelect를 호출하지 않음 when 영구 삭제 버튼 클릭`
- [x] T4 `[경계] TrashList — should "(제목 없음) 영구 삭제" 버튼을 표시 when 제목이 빈 노트`
- [x] A6 `[경계] App — should 미리보기 전환이 일어나지 않음 when 영구 삭제 버튼 클릭`
- [x] A7 `[경계] App — should deleteNote(DELETE)를 한 번만 호출 when 영구 삭제 Confirm의 확인을 연속으로 두 번 클릭`
- [x] A8 `[경계] App — should 미리보기가 그대로 유지되고 사이드바는 휴지통 뷰에 머묾 when 다른 노트를 미리보기 중 미리보기 중이 아닌 노트를 영구 삭제`

### 예외

- [x] D3 `[예외] deleteNote(Context) — should reject하고 notes와 trashedNotes를 바꾸지 않음 when 서버가 !res.ok 응답` (회귀)
- [x] A9 `[예외] App — should alert("영구 삭제에 실패했습니다")로 알리고 노트가 휴지통에 남음 when DELETE가 서버 오류로 실패`

## AC 커버리지

| AC                                                                                 | 시나리오        |
| ---------------------------------------------------------------------------------- | --------------- |
| 1. '영구 삭제'를 누르면 되돌릴 수 없다는 안내의 `Confirm`이 나타남                 | T1, T2, A1      |
| 2. 취소 → 서버 호출 없이 닫히고 노트는 휴지통에 남음                               | A2              |
| 3. 확인 → `DELETE /notes/:id` 호출, 응답 후 휴지통 목록에서 사라짐                 | D1, D2, A3      |
| 4. 미리보기 중이던 노트를 영구 삭제 → 미리보기가 비워짐                            | A5              |
| 5. 영구 삭제 후 새로고침해도 일반 목록·휴지통 어디에도 없음                        | D1, A3, A4 (\*) |
| 6. 서버 오류 → `alert`로 실패 알림, 노트는 휴지통에 남음                           | D3, A9          |
| 7. '영구 삭제' 버튼 클릭이 항목 선택(미리보기 전환)으로 번지지 않음                | T3, A6          |
| 8. 확인 연속 두 번 클릭 시 `DELETE`는 한 번만 호출됨                               | A7              |
| 9. 다른 노트를 미리보기 중 미리보기 아닌 노트 영구 삭제 → 미리보기 유지, 휴지통 뷰 | A8              |

(\*) AC 5의 "새로고침 후 부재"는 서버(json-server)가 DELETE를 반영하는 동작이라 단위 테스트에서는 `DELETE` 호출과 일반·휴지통 양쪽 제거로 대리 검증한다. 실제 새로고침은 E2E 범위다.

AC 밖 시나리오: T4(빈 제목의 `aria-label` 계약), D2(다른 노트 불변 계약).
