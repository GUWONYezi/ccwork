import { test, expect, type Page } from '@playwright/test';
import { createNote, deleteNotesByTitlePrefix, getNote, noteExists } from './helpers/notes';

const PREFIX = 'e2e-trash';

const uniqueTitle = (name: string) => `${PREFIX} ${name} ${Date.now()}`;

// 휴지통 노트로 준비한다 (삭제 시각은 API로 직접 기록)
const trashed = () => new Date().toISOString();

const heading = (page: Page, title: string) => page.getByRole('heading', { name: title });

const openTrash = (page: Page) => page.getByRole('button', { name: '휴지통', exact: true }).click();

// Confirm 대화상자에서 확인을 누르고, 서버 요청이 끝날 때까지 기다린다
async function confirmAndWait(page: Page, dialogName: string, method: 'PATCH' | 'DELETE') {
  const done = page.waitForResponse(
    (res) => res.url().includes('/notes') && res.request().method() === method,
  );
  await page
    .getByRole('alertdialog', { name: dialogName })
    .getByRole('button', { name: '확인' })
    .click();
  await done;
}

test.describe('휴지통', () => {
  test.afterEach(async ({ request }) => {
    await deleteNotesByTitlePrefix(request, PREFIX);
  });

  // 스토리: 노트를 삭제하면 휴지통으로 보내진다 / 휴지통 노트를 읽기 전용으로 미리 본다
  test('사용자가 노트를 삭제하면 일반 목록에서 사라지고 새로고침 후에도 휴지통에서 읽기 전용으로 볼 수 있다', async ({
    page,
    request,
  }) => {
    const title = uniqueTitle('삭제');
    const controlTitle = uniqueTitle('삭제 대조');
    const target = await createNote(request, { title, content: '삭제할 본문' });
    await createNote(request, { title: controlTitle, content: '그대로 남을 본문' });

    await page.goto('/');
    await heading(page, title)
      .locator('..')
      .getByRole('button', { name: '삭제', exact: true })
      .click();
    await confirmAndWait(page, '노트 삭제', 'PATCH');

    await page.reload();
    await expect(heading(page, controlTitle)).toBeVisible();
    await expect(heading(page, title)).toHaveCount(0);

    // 서버에서 지우지 않고 deletedAt만 기록한다 (휴지통 보관)
    expect((await getNote(request, target.id)).deletedAt).toBeTruthy();

    await openTrash(page);
    await expect(heading(page, controlTitle)).toHaveCount(0);
    await heading(page, title).click();
    await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
    await expect(page.getByText('삭제할 본문')).toBeVisible();
    await expect(page.getByLabel('노트 제목')).toHaveCount(0);
  });

  // 스토리: 휴지통의 노트를 확인 후 복구한다
  test('사용자가 휴지통 노트를 복구하면 새로고침 후에도 일반 목록에 있고 휴지통에는 없다', async ({
    page,
    request,
  }) => {
    const title = uniqueTitle('복구');
    await createNote(request, { title, content: '복구할 본문', deletedAt: trashed() });

    await page.goto('/');
    await openTrash(page);
    await page.getByRole('button', { name: `${title} 복구` }).click();
    await confirmAndWait(page, '노트 복구', 'PATCH');

    await page.reload();
    await expect(heading(page, title)).toBeVisible();

    await openTrash(page);
    await expect(heading(page, title)).toHaveCount(0);
  });

  // 스토리: 필요 없는 노트를 영구 삭제한다
  test('사용자가 휴지통 노트를 영구 삭제하면 새로고침 후에도 일반 목록과 휴지통 어디에도 없다', async ({
    page,
    request,
  }) => {
    const title = uniqueTitle('영구 삭제');
    const controlTitle = uniqueTitle('영구 삭제 대조');
    const target = await createNote(request, { title, content: '본문', deletedAt: trashed() });
    await createNote(request, { title: controlTitle, content: '그대로 남을 본문' });

    await page.goto('/');
    await openTrash(page);
    await page.getByRole('button', { name: `${title} 영구 삭제` }).click();
    await confirmAndWait(page, '영구 삭제', 'DELETE');

    await page.reload();
    await expect(heading(page, controlTitle)).toBeVisible();
    await expect(heading(page, title)).toHaveCount(0);

    await openTrash(page);
    await expect(heading(page, title)).toHaveCount(0);

    // 서버에서도 실제로 지워졌다
    expect(await noteExists(request, target.id)).toBe(false);
  });

  // 스토리: 휴지통을 비운다
  test('사용자가 휴지통을 비우면 새로고침 후에도 휴지통이 비어 있고 일반 노트는 그대로 남는다', async ({
    page,
    request,
  }) => {
    const first = await createNote(request, {
      title: uniqueTitle('비우기 1'),
      content: '본문',
      deletedAt: trashed(),
    });
    const second = await createNote(request, {
      title: uniqueTitle('비우기 2'),
      content: '본문',
      deletedAt: trashed(),
    });
    const controlTitle = uniqueTitle('비우기 대조');
    const control = await createNote(request, { title: controlTitle, content: '그대로 남을 본문' });

    await page.goto('/');
    await openTrash(page);
    await page.getByRole('button', { name: '휴지통 비우기' }).click();
    await page
      .getByRole('alertdialog', { name: '휴지통 비우기' })
      .getByRole('button', { name: '확인' })
      .click();
    // 모든 DELETE가 끝나면 목록이 빈 상태 문구로 바뀐다
    await expect(page.getByText('휴지통이 비어 있습니다')).toBeVisible();

    await page.reload();
    await expect(heading(page, controlTitle)).toBeVisible();

    await openTrash(page);
    await expect(page.getByText('휴지통이 비어 있습니다')).toBeVisible();
    await expect(page.getByRole('button', { name: '휴지통 비우기' })).toBeDisabled();

    // 서버에서도 휴지통 노트만 지워졌다
    expect(await noteExists(request, first.id)).toBe(false);
    expect(await noteExists(request, second.id)).toBe(false);
    expect(await noteExists(request, control.id)).toBe(true);
  });
});
