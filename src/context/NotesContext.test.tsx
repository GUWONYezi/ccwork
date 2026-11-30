import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { NotesProvider, useNotes } from './NotesContext';
import * as api from '../api/notes';
import type { Note } from '../types/note';

// 실제 서버(db.json)를 건드리지 않도록 api 모듈 전체를 대체한다
vi.mock('../api/notes');

const testNotes: Note[] = [
  {
    id: 'test-1',
    title: '테스트 노트 1',
    content: '내용 1',
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
  },
  {
    id: 'test-2',
    title: '테스트 노트 2',
    content: '내용 2',
    createdAt: '2025-01-02T00:00:00.000Z',
    updatedAt: '2025-01-02T00:00:00.000Z',
  },
];

describe('NotesContext.updateNote', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.fetchNotes).mockResolvedValue(testNotes);
  });

  // X1 — 회귀 테스트: 기존 Context가 이미 충족하는 동작이라 Red 단계에서도 통과한다.
  // 응답에만 있는 값(서버가 갱신한 updatedAt)을 넣어, updates를 로컬 병합하는 구현과 구분한다.
  it('should notes 배열의 해당 노트를 서버 응답(tags 포함)으로 교체 when tags를 포함한 updates를 전달', async () => {
    const updated: Note = {
      ...testNotes[0],
      tags: ['react', 'design'],
      updatedAt: '2025-01-15T09:00:00.000Z',
    };
    vi.mocked(api.updateNote).mockResolvedValue(updated);
    const { result } = renderHook(() => useNotes(), { wrapper: NotesProvider });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => result.current.updateNote('test-1', { tags: ['react', 'design'] }));

    expect(api.updateNote).toHaveBeenCalledWith('test-1', { tags: ['react', 'design'] });
    expect(result.current.notes.find((n) => n.id === 'test-1')).toEqual(updated);
    expect(result.current.notes.find((n) => n.id === 'test-2')).toEqual(testNotes[1]);
  });
});

describe('NotesContext.createNote 태그 (이슈 5)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.fetchNotes).mockResolvedValue(testNotes);
  });

  async function setup() {
    const hook = renderHook(() => useNotes(), { wrapper: NotesProvider });
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    return hook;
  }

  // 이슈 5 C1
  it("should api.createNote를 { title, content, tags: ['react'] }로 호출 when createNote('제목', '내용', ['react'])", async () => {
    vi.mocked(api.createNote).mockResolvedValue({
      ...testNotes[0],
      id: 'test-new',
      tags: ['react'],
    });
    const { result } = await setup();

    await act(() => result.current.createNote('제목', '내용', ['react']));

    expect(api.createNote).toHaveBeenCalledWith({
      title: '제목',
      content: '내용',
      tags: ['react'],
    });
  });

  // 이슈 5 C2
  // 회귀 테스트: 기존 Context가 서버 응답을 notes 끝에 이미 추가한다. Red 단계에서도 통과한다.
  // 응답에만 있는 값(id, 서버가 채운 시각)을 넣어, 입력을 로컬 병합하는 구현과 구분한다.
  it('should 서버 응답의 노트(tags 포함)를 notes 끝에 추가 when 생성 성공', async () => {
    const created: Note = {
      id: 'test-new',
      title: '제목',
      content: '내용',
      createdAt: '2025-01-15T09:00:00.000Z',
      updatedAt: '2025-01-15T09:00:00.000Z',
      tags: ['react'],
    };
    vi.mocked(api.createNote).mockResolvedValue(created);
    const { result } = await setup();

    await act(() => result.current.createNote('제목', '내용', ['react']));

    expect(result.current.notes).toEqual([...testNotes, created]);
  });

  // 이슈 5 C3
  it('should api.createNote를 tags: []로 호출 when tags 인자를 생략', async () => {
    vi.mocked(api.createNote).mockResolvedValue({ ...testNotes[0], id: 'test-new', tags: [] });
    const { result } = await setup();

    await act(() => result.current.createNote('제목', '내용'));

    expect(api.createNote).toHaveBeenCalledWith({ title: '제목', content: '내용', tags: [] });
  });

  // 이슈 5 C4
  // 회귀 테스트: 기존 Context가 실패 시 notes를 바꾸지 않고 에러를 이미 전파한다. Red 단계에서도 통과한다.
  it('should notes를 바꾸지 않고 에러를 전파 when api.createNote가 reject', async () => {
    vi.mocked(api.createNote).mockRejectedValue(new Error('Failed to create note'));
    const { result } = await setup();

    await expect(act(() => result.current.createNote('제목', '내용', ['react']))).rejects.toThrow(
      'Failed to create note',
    );

    expect(result.current.notes).toEqual(testNotes);
  });
});

describe('NotesContext 휴지통 (Trash 이슈 1)', () => {
  const trashedOld: Note = {
    id: 'test-trashed-old',
    title: '오래전에 삭제한 노트',
    content: '내용',
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
    deletedAt: '2025-01-05T12:00:00.000Z',
  };
  const trashedRecent: Note = {
    id: 'test-trashed-recent',
    title: '최근에 삭제한 노트',
    content: '내용',
    createdAt: '2025-01-02T00:00:00.000Z',
    updatedAt: '2025-01-02T00:00:00.000Z',
    deletedAt: '2025-01-20T12:00:00.000Z',
  };

  async function setup(initial: Note[]) {
    vi.mocked(api.fetchNotes).mockResolvedValue(initial);
    const hook = renderHook(() => useNotes(), { wrapper: NotesProvider });
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    return hook;
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should `PATCH`로 현재 일시의 `deletedAt`을 보내고 해당 노트를 `notes`에서 제거 when 서버가 성공 응답', async () => {
    const now = '2025-01-15T09:00:00.000Z';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(now));
    vi.mocked(api.updateNote).mockResolvedValue({ ...testNotes[0], deletedAt: now });
    const { result } = await setup(testNotes);

    await act(() => result.current.trashNote('test-1'));

    expect(api.updateNote).toHaveBeenCalledWith('test-1', { deletedAt: now });
    expect(result.current.notes.map((n) => n.id)).toEqual(['test-2']);
  });

  it('should 해당 노트를 `trashedNotes`에 포함 when 서버가 성공 응답', async () => {
    const now = '2025-01-15T09:00:00.000Z';
    const trashed: Note = { ...testNotes[0], deletedAt: now };
    vi.mocked(api.updateNote).mockResolvedValue(trashed);
    const { result } = await setup(testNotes);

    await act(() => result.current.trashNote('test-1'));

    expect(result.current.trashedNotes).toEqual([trashed]);
  });

  it('should `trashedNotes`를 최근 삭제 순으로 노출 when 삭제일이 다른 휴지통 노트가 여럿 있음', async () => {
    const { result } = await setup([trashedOld, testNotes[0], trashedRecent]);

    expect(result.current.trashedNotes.map((n) => n.id)).toEqual([
      'test-trashed-recent',
      'test-trashed-old',
    ]);
  });

  // 회귀 테스트: 기존 Context가 이미 모든 노트를 `notes`로 노출해 Red 단계에서도 통과한다.
  it('should 모든 노트를 `notes`에 표시하고 에러가 나지 않음 when 서버 데이터가 전부 `deletedAt` 없음', async () => {
    const { result } = await setup(testNotes);

    expect(result.current.error).toBeNull();
    expect(result.current.notes).toEqual(testNotes);
  });

  it('should 삭제된 노트를 `notes`에서 제외 when 초기 로딩 데이터에 `deletedAt`이 있는 노트가 섞여 있음', async () => {
    const { result } = await setup([testNotes[0], trashedOld, testNotes[1]]);

    expect(result.current.notes.map((n) => n.id)).toEqual(['test-1', 'test-2']);
  });

  it('should reject하고 `notes`를 바꾸지 않음 when 서버가 `!res.ok` 응답', async () => {
    vi.mocked(api.updateNote).mockRejectedValue(new Error('Failed to update note'));
    const { result } = await setup(testNotes);

    await act(async () => {
      await expect(result.current.trashNote('test-1')).rejects.toThrow('Failed to update note');
    });

    expect(result.current.notes).toEqual(testNotes);
    expect(result.current.trashedNotes).toEqual([]);
  });
});

describe('NotesContext.restoreNote (Trash 이슈 3)', () => {
  const trashedTagged: Note = {
    id: 'test-trashed-1',
    title: '태그가 있는 삭제 노트',
    content: '내용',
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
    deletedAt: '2025-01-10T12:00:00.000Z',
    tags: ['react', 'design'],
  };
  const trashedOther: Note = {
    id: 'test-trashed-2',
    title: '다른 삭제 노트',
    content: '내용',
    createdAt: '2025-01-02T00:00:00.000Z',
    updatedAt: '2025-01-02T00:00:00.000Z',
    deletedAt: '2025-01-05T12:00:00.000Z',
  };
  const restoredAt = '2025-02-01T12:00:00.000Z';
  // 서버가 돌려주는 복구된 노트: deletedAt 제거, updatedAt 갱신, tags 유지
  const restored: Note = { ...trashedTagged, deletedAt: null, updatedAt: restoredAt };

  async function setup(initial: Note[]) {
    vi.mocked(api.fetchNotes).mockResolvedValue(initial);
    const hook = renderHook(() => useNotes(), { wrapper: NotesProvider });
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    return hook;
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // R1
  it('should api.updateNote를 해당 id와 { deletedAt: null }로 호출 when restoreNote(id)', async () => {
    vi.mocked(api.updateNote).mockResolvedValue(restored);
    const { result } = await setup([testNotes[0], trashedTagged]);

    await act(() => result.current.restoreNote('test-trashed-1'));

    expect(api.updateNote).toHaveBeenCalledTimes(1);
    expect(api.updateNote).toHaveBeenCalledWith('test-trashed-1', { deletedAt: null });
  });

  // R2
  it('should 해당 노트를 trashedNotes에서 제거하고 notes에 포함 when 서버가 성공 응답', async () => {
    vi.mocked(api.updateNote).mockResolvedValue(restored);
    const { result } = await setup([testNotes[0], trashedTagged]);

    await act(() => result.current.restoreNote('test-trashed-1'));

    expect(result.current.trashedNotes.map((n) => n.id)).toEqual([]);
    expect(result.current.notes.map((n) => n.id)).toContain('test-trashed-1');
  });

  // R3
  it('should 서버 응답의 updatedAt과 tags를 가진 노트로 notes에 반영 when 태그가 있는 휴지통 노트를 복구', async () => {
    vi.mocked(api.updateNote).mockResolvedValue(restored);
    const { result } = await setup([testNotes[0], trashedTagged]);

    await act(() => result.current.restoreNote('test-trashed-1'));

    const note = result.current.notes.find((n) => n.id === 'test-trashed-1');
    expect(note).toEqual(restored);
    expect(note?.updatedAt).toBe(restoredAt);
    expect(note?.tags).toEqual(['react', 'design']);
  });

  // R4
  it('should 다른 휴지통 노트와 일반 노트를 그대로 둠 when 휴지통 노트 하나만 복구', async () => {
    vi.mocked(api.updateNote).mockResolvedValue(restored);
    const { result } = await setup([testNotes[0], trashedTagged, trashedOther, testNotes[1]]);

    await act(() => result.current.restoreNote('test-trashed-1'));

    expect(result.current.trashedNotes).toEqual([trashedOther]);
    expect(result.current.notes.find((n) => n.id === 'test-1')).toEqual(testNotes[0]);
    expect(result.current.notes.find((n) => n.id === 'test-2')).toEqual(testNotes[1]);
  });

  // R5
  it('should reject하고 notes와 trashedNotes를 바꾸지 않음 when 서버가 !res.ok 응답', async () => {
    vi.mocked(api.updateNote).mockRejectedValue(new Error('Failed to update note'));
    const { result } = await setup([testNotes[0], trashedTagged]);

    await act(async () => {
      await expect(result.current.restoreNote('test-trashed-1')).rejects.toThrow(
        'Failed to update note',
      );
    });

    expect(result.current.notes).toEqual([testNotes[0]]);
    expect(result.current.trashedNotes).toEqual([trashedTagged]);
  });
});

describe('NotesContext.deleteNote 영구 삭제 (Trash 이슈 4)', () => {
  const trashedA: Note = {
    id: 'test-trashed-1',
    title: '삭제 노트 A',
    content: '내용',
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
    deletedAt: '2025-01-10T12:00:00.000Z',
  };
  const trashedB: Note = {
    id: 'test-trashed-2',
    title: '삭제 노트 B',
    content: '내용',
    createdAt: '2025-01-02T00:00:00.000Z',
    updatedAt: '2025-01-02T00:00:00.000Z',
    deletedAt: '2025-01-05T12:00:00.000Z',
  };

  async function setup(initial: Note[]) {
    vi.mocked(api.fetchNotes).mockResolvedValue(initial);
    const hook = renderHook(() => useNotes(), { wrapper: NotesProvider });
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    return hook;
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // D1
  // 회귀 테스트: 기존 NotesContext.deleteNote가 이미 충족하는 동작이라 Red 단계에서도 통과한다.
  it('should 해당 노트를 trashedNotes와 notes에서 제거 when 서버가 성공 응답', async () => {
    vi.mocked(api.deleteNote).mockResolvedValue(undefined);
    const { result } = await setup([testNotes[0], trashedA]);

    await act(() => result.current.deleteNote('test-trashed-1'));

    expect(api.deleteNote).toHaveBeenCalledWith('test-trashed-1');
    expect(result.current.trashedNotes.map((n) => n.id)).toEqual([]);
    expect(result.current.notes.map((n) => n.id)).not.toContain('test-trashed-1');
  });

  // D2
  // 회귀 테스트: 기존 NotesContext.deleteNote가 이미 충족하는 동작이라 Red 단계에서도 통과한다.
  it('should 다른 휴지통 노트와 일반 노트를 그대로 둠 when 휴지통 노트 하나만 영구 삭제', async () => {
    vi.mocked(api.deleteNote).mockResolvedValue(undefined);
    const { result } = await setup([testNotes[0], trashedA, trashedB, testNotes[1]]);

    await act(() => result.current.deleteNote('test-trashed-1'));

    expect(result.current.trashedNotes).toEqual([trashedB]);
    expect(result.current.notes).toEqual([testNotes[0], testNotes[1]]);
  });

  // D3
  // 회귀 테스트: 기존 NotesContext.deleteNote가 이미 충족하는 동작이라 Red 단계에서도 통과한다.
  it('should reject하고 notes와 trashedNotes를 바꾸지 않음 when 서버가 !res.ok 응답', async () => {
    vi.mocked(api.deleteNote).mockRejectedValue(new Error('Failed to delete note'));
    const { result } = await setup([testNotes[0], trashedA]);

    await act(async () => {
      await expect(result.current.deleteNote('test-trashed-1')).rejects.toThrow(
        'Failed to delete note',
      );
    });

    expect(result.current.notes).toEqual([testNotes[0]]);
    expect(result.current.trashedNotes).toEqual([trashedA]);
  });
});

describe('NotesContext.emptyTrash 휴지통 비우기 (Trash 이슈 5)', () => {
  const trashedA: Note = {
    id: 'test-trashed-1',
    title: '삭제 노트 A',
    content: '내용',
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
    deletedAt: '2025-01-10T12:00:00.000Z',
  };
  const trashedB: Note = {
    id: 'test-trashed-2',
    title: '삭제 노트 B',
    content: '내용',
    createdAt: '2025-01-02T00:00:00.000Z',
    updatedAt: '2025-01-02T00:00:00.000Z',
    deletedAt: '2025-01-05T12:00:00.000Z',
  };

  async function setup(initial: Note[]) {
    vi.mocked(api.fetchNotes).mockResolvedValue(initial);
    const hook = renderHook(() => useNotes(), { wrapper: NotesProvider });
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    return hook;
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // E1
  it('should 휴지통 노트 각각에 DELETE를 호출하고 trashedNotes를 빈 배열로 만듦 when 서버가 모두 성공 응답', async () => {
    vi.mocked(api.deleteNote).mockResolvedValue(undefined);
    const { result } = await setup([testNotes[0], trashedA, trashedB]);

    await act(() => result.current.emptyTrash());

    expect(api.deleteNote).toHaveBeenCalledTimes(2);
    expect(api.deleteNote).toHaveBeenCalledWith('test-trashed-1');
    expect(api.deleteNote).toHaveBeenCalledWith('test-trashed-2');
    expect(result.current.trashedNotes).toEqual([]);
  });

  // E2
  it('should 일반 노트를 그대로 둠 when 휴지통과 일반 노트가 섞여 있는 상태에서 호출', async () => {
    vi.mocked(api.deleteNote).mockResolvedValue(undefined);
    const { result } = await setup([testNotes[0], trashedA, trashedB, testNotes[1]]);

    await act(() => result.current.emptyTrash());

    expect(api.deleteNote).toHaveBeenCalledTimes(2);
    expect(api.deleteNote).not.toHaveBeenCalledWith('test-1');
    expect(api.deleteNote).not.toHaveBeenCalledWith('test-2');
    expect(result.current.notes).toEqual([testNotes[0], testNotes[1]]);
  });

  // E3
  it('should DELETE를 호출하지 않고 resolve when 휴지통이 비어 있음', async () => {
    const { result } = await setup(testNotes);

    await act(async () => {
      await expect(result.current.emptyTrash()).resolves.toBeUndefined();
    });

    expect(api.deleteNote).not.toHaveBeenCalled();
    expect(result.current.notes).toEqual(testNotes);
  });

  // E4
  it('should reject하고 성공한 노트만 제거하며 실패한 노트는 trashedNotes에 남김 when 일부 DELETE가 !res.ok 응답', async () => {
    vi.mocked(api.deleteNote).mockImplementation(async (id) => {
      if (id === 'test-trashed-2') throw new Error('Failed to delete note');
    });
    const { result } = await setup([testNotes[0], trashedA, trashedB]);

    await act(async () => {
      await expect(result.current.emptyTrash()).rejects.toThrow();
    });

    expect(api.deleteNote).toHaveBeenCalledTimes(2);
    expect(result.current.trashedNotes).toEqual([trashedB]);
    expect(result.current.notes).toEqual([testNotes[0]]);
  });

  // E5
  it('should reject하고 어떤 노트도 제거하지 않음 when 모든 DELETE가 실패', async () => {
    vi.mocked(api.deleteNote).mockRejectedValue(new Error('Failed to delete note'));
    const { result } = await setup([testNotes[0], trashedA, trashedB]);

    await act(async () => {
      await expect(result.current.emptyTrash()).rejects.toThrow();
    });

    expect(api.deleteNote).toHaveBeenCalledTimes(2);
    expect(result.current.trashedNotes.map((n) => n.id).sort()).toEqual([
      'test-trashed-1',
      'test-trashed-2',
    ]);
    expect(result.current.notes).toEqual([testNotes[0]]);
  });
});
