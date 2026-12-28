import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ThemeProvider } from '@/hooks/useTheme';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { EditorView } from '@codemirror/view';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import JsonRouting from '@/pages/JsonRouting';

const { post, get, createMock, updateMock, hydrateMock } = vi.hoisted(() => ({
  post: vi.fn(),
  get: vi.fn(),
  createMock: vi.fn(async () => ({ success: true, obj: {} })),
  updateMock: vi.fn(async () => ({ success: true, obj: {} })),
  hydrateMock: vi.fn(async () => ({
    client: {
      email: 'MyIphone',
      enable: true,
      subId: 'abc123',
      id: '11111111-1111-4111-8111-111111111111',
      totalGB: 0,
      expiryTime: 0,
      flow: 'xtls-rprx-vision',
    },
    inboundIds: [1, 23],
    externalLinks: [],
    tunnelAllowedIPs: {},
  })),
}));
vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  HttpUtil: { post, get },
}));
vi.mock('@/hooks/useWebSocket', () => ({ useWebSocket: vi.fn() }));
vi.mock('@/hooks/useClients', () => ({
  useClients: () => ({
    clients: [
      {
        email: 'MyIphone',
        enable: true,
        subId: 'abc123',
        totalGB: 0,
        expiryTime: 0,
        traffic: { up: 1024, down: 2048, total: 0, expiryTime: 0, enable: true },
      },
    ],
    inbounds: [
      { id: 1, tag: 'in-443-tcp', remark: '🇫🇮 Финляндия [TCP]', protocol: 'vless', enable: true },
      { id: 23, tag: 'n7-in-443-tcp', remark: '🇸🇪 Швеция [TCP]', protocol: 'vless', enable: true },
    ],
    onlines: ['MyIphone'],
    allGroups: [],
    tgBotEnable: false,
    trafficDiff: 0,
    clientSpeed: {},
    hydrate: hydrateMock,
    create: createMock,
    update: updateMock,
    remove: vi.fn(),
    attach: vi.fn(async () => ({ success: true })),
    detach: vi.fn(async () => ({ success: true })),
    setExternalLinks: vi.fn(),
    setEnable: vi.fn(),
    resetTraffic: vi.fn(),
    refresh: vi.fn(),
    applyTrafficEvent: vi.fn(),
    applyClientStatsEvent: vi.fn(),
  }),
}));

afterEach(() => {
  cleanup();
  post.mockReset();
  get.mockReset();
  localStorage.clear();
});

const MOCK_TPL = { revision: '1', template: '{"routing":{"rules":[]},"dns":{}}', backup: 'no' };

const MOCK_DASH = {
  subJsonURI: 'https://example.com/sub/',
  baseInbounds: [
    { id: 1, tag: 'in-443-tcp', remark: '🇫🇮 Финляндия [TCP]', protocol: 'vless', port: 443, enable: true },
    { id: 23, tag: 'n7-in-443-tcp', remark: '🇸🇪 Швеция [TCP]', protocol: 'vless', port: 443, enable: true },
  ],
  clients: [
    {
      id: 4,
      email: 'MyIphone',
      subId: 'abc123',
      enable: true,
      limitHwid: 0,
      groupName: '',
      comment: '',
      customized: false,
      config: null,
      effectiveItems: [
        { key: 'auto:auto-eu', type: 'auto', remarks: '🇪🇺 Автовыбор ⚡', protocol: 'balancer', enabled: true },
        { key: 'base:🇫🇮 Финляндия [TCP]', type: 'base', remarks: '🇫🇮 Финляндия [TCP]', protocol: 'vless', enabled: true },
        { key: 'extra:de-tcp', type: 'extra', id: 'de-tcp', remarks: '🇩🇪 Германия [TCP]', protocol: 'vless', enabled: true },
      ],
      customCount: 0,
    },
  ],
  state: {
    version: 1,
    autoBalancer: {
      id: 'auto-eu',
      enabled: true,
      remarks: '🇪🇺 Автовыбор ⚡',
      members: [
        { match: 'Финляндия [TCP]', tag: 'auto-fi1', cost: 1 },
        { match: 'Швеция [TCP]', tag: 'auto-se', cost: 100 },
      ],
      fallbackTag: 'auto-se',
      probeURL: 'https://www.gstatic.com/generate_204',
      probeInterval: '30s',
      maxRTT: '3s',
    },
    extras: [
      {
        id: 'de-tcp',
        enabled: true,
        defaultForNew: true,
        remarks: '🇩🇪 Германия [TCP]',
        position: 'bottom',
        outbounds: [{ protocol: 'vless', tag: 'proxy', settings: {} }],
      },
    ],
    clients: {},
  },
  stateRevision: 'rev-1',
  stateBackup: 'no',
  templateModel: MOCK_TPL,
};

it.each(['light', 'dark', 'ultra'])(
  'JSON subscriptions unified load, client modal, and template editor in %s mode',
  async (mode) => {
    localStorage.setItem('theme-mode', mode === 'light' ? 'light' : 'dark');
    localStorage.setItem('isUltraDarkThemeEnabled', String(mode === 'ultra'));

    post.mockImplementation(async (url: string, body?: { action?: string }) => {
      if (!url.endsWith('profile')) return { success: true, obj: {} };
      if (body?.action === 'dashboard') return { success: true, obj: MOCK_DASH, msg: '' };
      if (body?.action === 'save') return { success: true, obj: MOCK_TPL, msg: 'OK' };
      if (body?.action === 'save_client') return { success: true, obj: MOCK_DASH, msg: 'Saved' };
      return { success: true, obj: MOCK_DASH, msg: 'OK' };
    });

    const router = createMemoryRouter([{ path: '/', element: <JsonRouting /> }]);
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <ThemeProvider>
          <RouterProvider router={router} />
        </ThemeProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getByText('MyIphone')).toBeTruthy());
    // Single-request dashboard load — should NOT fire parallel `read`
    expect(post.mock.calls.filter((c) => c[1]?.action === 'read').length).toBe(0);
    expect(screen.getByText('Создать клиента')).toBeTruthy();
    expect(container.querySelector('.xray-page')?.classList.contains('is-dark')).toBe(
      mode !== 'light',
    );
    expect(container.querySelector('.xray-page')?.classList.contains('is-ultra')).toBe(
      mode === 'ultra',
    );

    // Open unified JSON client editor and save
    fireEvent.click(screen.getByText('Редактор JSON'));
    await waitFor(() => expect(screen.getByText('Сохранить клиента и JSON')).toBeTruthy());
    expect(screen.getByText('Основные и лимиты')).toBeTruthy();
    expect(screen.getByText('JSON-аутбаунды и порядок')).toBeTruthy();
    expect(screen.getByText('Сырой JSON клиента')).toBeTruthy();
    fireEvent.click(screen.getByText('Сохранить клиента и JSON'));
    await waitFor(() =>
      expect(post.mock.calls.some((c) => c[1]?.action === 'save_client')).toBe(true),
    );

    // Open standalone Create JSON Client modal and verify JSON outbounds tab is present
    fireEvent.click(screen.getByText('Создать клиента'));
    await waitFor(() => expect(screen.getByText('Создать клиента и JSON')).toBeTruthy());
    fireEvent.click(screen.getByText('Отмена'));

    // Open Catalog tab and verify standalone "Новый аутбаунд" modal has randomized fields
    fireEvent.click(within(container).getByText(/Аутбаунды и Автовыбор/));
    await waitFor(() => expect(within(container).getByText('Новый аутбаунд')).toBeTruthy());
    fireEvent.click(within(container).getByText('Новый аутбаунд'));
    await waitFor(() => expect(screen.getByText('Новый JSON-аутбаунд')).toBeTruthy());
    const uuidInput = screen.getByPlaceholderText('UUID') as HTMLInputElement;
    expect(uuidInput.value.length).toBeGreaterThan(20);
    const cancelBtns = screen.getAllByText('Отмена');
    fireEvent.click(cancelBtns[cancelBtns.length - 1]);

    // Template tab is ALREADY loaded without clicking any "Load template" button!
    fireEvent.click(screen.getByText('Общий шаблон JSON'));
    await waitFor(() => expect(container.querySelector('.cm-editor')).toBeTruthy());
    const view = () => EditorView.findFromDOM(container.querySelector<HTMLElement>('.cm-editor')!)!;
    fireEvent.click(screen.getByText('DNS'));
    expect(view().state.doc.toString()).toBe('{}');
    await act(async () =>
      view().dispatch({ changes: { from: 0, to: 2, insert: '{"servers":["1.1.1.1"]}' } }),
    );
    fireEvent.click(screen.getByText('Весь JSON'));
    expect(JSON.parse(view().state.doc.toString())).toEqual({
      routing: { rules: [] },
      dns: { servers: ['1.1.1.1'] },
    });
    fireEvent.click(screen.getByText('Проверить и сохранить'));
    await waitFor(() => expect(post.mock.calls.some((c) => c[1]?.action === 'save')).toBe(true));
  },
);
