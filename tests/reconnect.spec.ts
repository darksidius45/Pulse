import { expect, test, type APIRequestContext, type Page, type WebSocketRoute } from '@playwright/test';

async function createSession(request: APIRequestContext) {
  const created = await request.post('/api/polls', { data: { title: 'Проверка переподключения' } });
  expect(created.ok()).toBeTruthy();
  const { id } = await created.json();
  const saved = await request.put(`/api/polls/${id}`, {
    data: {
      title: 'Проверка переподключения',
      questions: ['Первый вопрос', 'Второй вопрос'].map((title, index) => ({
        id: `question-${index}`, title, type: 'choice',
        options: [{ id: 'a', label: 'Вариант А' }, { id: 'b', label: 'Вариант Б' }],
      })),
    },
  });
  expect(saved.ok()).toBeTruthy();
  const started = await request.post(`/api/polls/${id}/sessions`);
  expect(started.ok()).toBeTruthy();
  return await started.json() as { sessionId: string; code: string; hostToken: string };
}

async function openHost(page: Page, { sessionId, hostToken }: Awaited<ReturnType<typeof createSession>>) {
  await page.addInitScript(({ sessionId, hostToken }) => {
    localStorage.setItem(`pulse:host:${sessionId}`, hostToken);
  }, { sessionId, hostToken });
  await page.goto(`/present/${sessionId}`);
  await expect(page.getByTitle('Подключено участников')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { name: 'Первый вопрос' })).toBeVisible();
}

async function controlConnection(page: Page) {
  let offline = false;
  let dropAck = false;
  let active: WebSocketRoute | undefined;

  const cut = () => {
    offline = true;
    active?.close();
  };

  await page.routeWebSocket('**/socket.io/**', (route) => {
    if (offline) {
      route.close();
      return;
    }
    active = route;
    const server = route.connectToServer();

    server.onMessage((message) => {
      // Engine.IO «4» (message) + Socket.IO «3» (ack).
      if (dropAck && typeof message === 'string' && message.startsWith('43')) {
        dropAck = false;
        cut();
        return;
      }
      route.send(message);
    });
  });
  await page.route('**/socket.io/**', (route) => offline ? route.abort() : route.continue());

  return {
    cut,
    restore: () => { offline = false; },
    dropNextAck: () => { dropAck = true; },
  };
}

async function vote(page: Page, option = 'Вариант А') {
  await page.getByRole('button', { name: option }).click();
  await page.getByRole('button', { name: /^(Отправить|Изменить ответ)$/ }).click();
}

test('ведущий восстанавливает текущий вопрос, результаты и управление', async ({ context, page, request }) => {
  const session = await createSession(request);
  const link = await controlConnection(page);
  await openHost(page, session);

  const otherHost = await context.newPage();
  const audience = await context.newPage();
  await openHost(otherHost, session);
  await audience.goto(`/j/${session.code}`);

  link.cut();
  const warning = page.getByText('Нет связи с сервером, переподключаемся…');
  await expect(warning).toBeVisible();
  await expect(page.getByRole('button', { name: 'Закрыть голосование (L)' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Завершить' })).toBeDisabled();
  await page.keyboard.press('h');

  await otherHost.keyboard.press('ArrowRight');
  await expect(audience.getByRole('heading', { name: 'Второй вопрос' })).toBeVisible();
  await vote(audience);
  await expect(audience.getByText(/Голос принят/)).toBeVisible();
  await otherHost.keyboard.press('l');
  await expect(audience.getByText('Голосование закрыто')).toBeVisible();

  link.restore();
  await expect(warning).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Второй вопрос' })).toBeVisible();
  await expect(page.getByText(/^1 ответ$/)).toBeVisible();
  await expect(page.getByTitle('Подключено участников')).toHaveText(/в зале\s*1/);
  const openVoting = page.getByRole('button', { name: 'Открыть голосование (L)' });
  await expect(openVoting).toBeEnabled();
  await page.keyboard.press('l');
  await expect(audience.getByRole('button', { name: 'Вариант А' })).toBeEnabled();
});

test('участник возвращается с сохранённым ответом, если подтверждение потерялось', async ({ context, page, request }) => {
  const session = await createSession(request);
  const host = await context.newPage();
  await openHost(host, session);
  const link = await controlConnection(page);
  await page.goto(`/j/${session.code}`);
  await expect(page.getByRole('heading', { name: 'Первый вопрос' })).toBeVisible();
  const count = host.getByTitle('Подключено участников');
  await expect(count).toHaveText(/в зале\s*1/);

  link.dropNextAck();
  await vote(page);
  const warning = page.getByText('Нет связи, переподключаемся…');
  await expect(warning).toBeVisible();
  await expect(page.getByRole('button', { name: 'Отправить' })).toBeDisabled();
  await expect(count).toHaveText(/в зале\s*0/);
  await expect(host.getByText(/^1 ответ$/)).toBeVisible();

  link.restore();
  await expect(warning).toBeHidden();
  await expect(page.getByText(/Голос принят/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Вариант А' })).toHaveAttribute('aria-pressed', 'true');
  await expect(count).toHaveText(/в зале\s*1/);
  await vote(page, 'Вариант Б');
  await expect(page.getByText(/Голос принят/)).toBeVisible();
  await expect(host.getByText(/^1 ответ$/)).toBeVisible();

  link.cut();
  await expect(warning).toBeVisible();
  await host.keyboard.press('ArrowRight');
  await expect(host.getByRole('heading', { name: 'Второй вопрос' })).toBeVisible();
  link.restore();
  await expect(page.getByRole('heading', { name: 'Второй вопрос' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Вариант Б' })).toHaveAttribute('aria-pressed', 'false');
});

test('участник видит завершение сессии, пропущенное из-за обрыва', async ({ context, page, request }) => {
  const session = await createSession(request);
  const host = await context.newPage();
  await openHost(host, session);
  const link = await controlConnection(page);
  await page.goto(`/j/${session.code}`);
  await expect(page.getByRole('heading', { name: 'Первый вопрос' })).toBeVisible();

  link.cut();
  await expect(page.getByText('Нет связи, переподключаемся…')).toBeVisible();
  await host.keyboard.press('Shift');
  host.once('dialog', (dialog) => dialog.accept());
  await host.getByRole('button', { name: 'Завершить' }).click();
  await expect(host.getByText('Сессия завершена', { exact: true })).toBeVisible();

  link.restore();
  await expect(page.getByText('Спасибо за ответы!')).toBeVisible();

  const newcomer = await context.newPage();
  await newcomer.goto(`/j/${session.code}`);
  await expect(newcomer.getByRole('alert')).toHaveText('Сессия с таким кодом не найдена или уже закончилась');
});
