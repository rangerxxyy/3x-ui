import { lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Col,
  ConfigProvider,
  Input,
  InputNumber,
  Layout,
  Modal,
  Popconfirm,
  Radio,
  Row,
  Segmented,
  Select,
  Space,
  Spin,
  Statistic,
  Switch,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import type { TableColumnsType } from 'antd';
import {
  CodeOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  ImportOutlined,
  LockOutlined,
  PartitionOutlined,
  PlusOutlined,
  ReloadOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  UndoOutlined,
  UserAddOutlined,
} from '@ant-design/icons';
import { useTheme } from '@/hooks/useTheme';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { useClients, type ClientRecord, type ExternalLink, type ExternalLinkInput } from '@/hooks/useClients';
import { useWebSocket } from '@/hooks/useWebSocket';
import AppSidebar from '@/layouts/AppSidebar';
import { JsonEditor } from '@/components/form';
import { LazyMount } from '@/components/utility';
import ClientTrafficCell from '@/components/clients/ClientTrafficCell';
import { ClientStatusSpeedCell } from './clients/RowCells';
import { parseJsonObject } from '@/lib/xray/json-error';
import { HttpUtil } from '@/utils';
import { setMessageInstance } from '@/utils/messageBus';
import JsonClientModal, { type UnifiedClientSavePayload } from './json-routing/JsonClientModal';
import SingleOutboundModal from './json-routing/SingleOutboundModal';
import ExtraProfileDrawer from './json-routing/ExtraProfileDrawer';
import PreviewModal from './json-routing/PreviewModal';
import type {
  AutoBalancerSpec,
  ClientPreviewData,
  DashboardData,
  ExtraProfile,
  JsonClientSummary,
  TemplateModel,
} from './json-routing/types';
import './xray/XrayPage.css';
import './clients/ClientsPage.css';
import './json-routing/JsonRouting.css';

const ClientFormModal = lazy(() => import('./clients/ClientFormModal'));

const API_URL = '/panel/json-routing/profile';
const JSON_OPTS = {
  headers: { 'Content-Type': 'application/json' },
  silent: true,
  timeout: 30000,
} as const;

const TEMPLATE_SECTIONS = [
  ['', 'Весь JSON'],
  ['routing', 'Маршрутизация'],
  ['dns', 'DNS'],
  ['inbounds', 'Входящие'],
  ['log', 'Журнал'],
  ['policy', 'Политики'],
];

const ITEM_TAG_COLORS: Record<string, string> = {
  auto: 'purple',
  base: 'blue',
  extra: 'cyan',
  custom: 'orange',
};

const pretty = (v: unknown) => JSON.stringify(v, null, 2);

function formatExpiry(ms?: number): string {
  if (!ms) return '∞';
  if (ms < 0) return `−${Math.round(Math.abs(ms) / 86400000)} дн.`;
  const d = new Date(ms);
  return d.toLocaleDateString('ru-RU');
}

export default function JsonRouting() {
  const { isDark, isUltra, antdThemeConfig } = useTheme();
  const { isMobile } = useMediaQuery();
  const [messageApi, messageContextHolder] = message.useMessage();
  const [modalApi, antModalContextHolder] = Modal.useModal();
  useEffect(() => {
    setMessageInstance(messageApi);
  }, [messageApi]);

  // Live 3x-UI clients (traffic, online status, live speed, create/edit/delete/resetTraffic)
  const clientsHook = useClients({ list: true });
  const {
    clients: xuiClients,
    inbounds: xuiInbounds,
    onlines,
    allGroups,
    tgBotEnable,
    trafficDiff,
    clientSpeed,
    hydrate,
    create: createClient,
    update: updateClient,
    remove: removeClient,
    attach: attachInbounds,
    detach: detachInbounds,
    setExternalLinks,
    setEnable: setClientEnable,
    resetTraffic,
    refresh: refreshXuiClients,
    applyTrafficEvent,
    applyClientStatsEvent,
  } = clientsHook;

  useWebSocket({
    onTraffic: applyTrafficEvent,
    onClientStats: applyClientStatsEvent,
  });

  const xuiByEmail = useMemo(() => {
    const m = new Map<string, ClientRecord>();
    for (const c of xuiClients) {
      if (c?.email) m.set(c.email, c);
    }
    return m;
  }, [xuiClients]);

  const onlineSet = useMemo(() => new Set(onlines), [onlines]);

  const [activeTab, setActiveTab] = useState('clients');
  const [busy, setBusy] = useState(false);
  const [togglingEmail, setTogglingEmail] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'error' | 'success'; text: string }>();

  // --- Dashboard (clients + catalog + autoBalancer + template in ONE request) ---
  const [dash, setDash] = useState<DashboardData>();
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'custom' | 'default'>('all');
  const [jsonClientModal, setJsonClientModal] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    initialTab: 'basic' | 'outbounds' | 'raw';
    jsonClient: JsonClientSummary | null;
    xuiClient: ClientRecord | null;
    attachedInboundIds: number[];
  }>({
    open: false,
    mode: 'create',
    initialTab: 'basic',
    jsonClient: null,
    xuiClient: null,
    attachedInboundIds: [],
  });
  const [singleOutboundOpen, setSingleOutboundOpen] = useState(false);
  const [editingSingleOutbound, setEditingSingleOutbound] = useState<ExtraProfile | null>(null);
  const [extraDrawerOpen, setExtraDrawerOpen] = useState(false);
  const [editingExtra, setEditingExtra] = useState<ExtraProfile | null>(null);
  const [previewData, setPreviewData] = useState<ClientPreviewData | null>(null);
  const [autoDraft, setAutoDraft] = useState<AutoBalancerSpec | null>(null);

  // --- Native 3x-UI ClientFormModal (create / edit traffic, HWID, expiry, UUID, flow...) ---
  const [clientFormOpen, setClientFormOpen] = useState(false);
  const [clientFormSession, setClientFormSession] = useState<{
    id: number;
    mode: 'add' | 'edit';
    client: ClientRecord | null;
    attachedIds?: number[];
    externalLinks?: ExternalLink[];
    tunnelAllowedIPs?: Record<number, string>;
  }>({ id: 0, mode: 'add', client: null });
  const formSeq = useRef(0);

  // --- Global JSON Template ---
  const [savedTpl, setSavedTpl] = useState<TemplateModel>();
  const [section, setSection] = useState('');
  const [fullTpl, setFullTpl] = useState('');
  const [rawTpl, setRawTpl] = useState('');

  const started = useRef(false);

  function showError(text: string) {
    setNotice({ type: 'error', text });
  }

  const copyText = useCallback(
    async (text: string, label = 'Скопировано') => {
      try {
        await navigator.clipboard.writeText(text);
        messageApi.success(label);
      } catch {
        messageApi.error('Не удалось скопировать в буфер обмена');
      }
    },
    [messageApi],
  );

  function resetTemplate(m: TemplateModel) {
    setSavedTpl(m);
    setSection('');
    setFullTpl(m.template);
    setRawTpl(m.template);
  }

  function applyDashboard(d: DashboardData, updateTemplate = false) {
    setDash(d);
    setAutoDraft(structuredClone(d.state.autoBalancer));
    if (updateTemplate && d.templateModel?.template) {
      resetTemplate(d.templateModel);
    }
  }

  const loadAll = useCallback(async () => {
    setBusy(true);
    setNotice(undefined);
    const res = await HttpUtil.post<DashboardData>(API_URL, { action: 'dashboard' }, JSON_OPTS);
    setBusy(false);
    if (res.success && res.obj) {
      applyDashboard(res.obj, true);
    } else {
      showError(res.msg || 'Не удалось загрузить данные JSON-подписок.');
    }
  }, []);

  useEffect(() => {
    if (!started.current) {
      started.current = true;
      void loadAll();
    }
  }, [loadAll]);

  // --- Unified JSON Client Modal handlers (Create & Edit client + JSON outbounds + raw JSON) ---
  function openCreateClient() {
    setJsonClientModal({
      open: true,
      mode: 'create',
      initialTab: 'basic',
      jsonClient: null,
      xuiClient: null,
      attachedInboundIds: [],
    });
  }

  async function openUnifiedEditClient(
    record: JsonClientSummary,
    initialTab: 'basic' | 'outbounds' | 'raw' = 'outbounds',
  ) {
    const row = xuiByEmail.get(record.email) ?? null;
    const full = await hydrate(record.email, true).catch(() => null);
    setJsonClientModal({
      open: true,
      mode: 'edit',
      initialTab,
      jsonClient: record,
      xuiClient: full ? ({ ...(row ?? {}), ...full.client } as ClientRecord) : row,
      attachedInboundIds: full ? [...full.inboundIds] : [],
    });
  }

  async function handleSaveUnifiedClient(p: UnifiedClientSavePayload): Promise<boolean> {
    if (!dash) return false;
    setBusy(true);
    setNotice(undefined);
    try {
      if (p.mode === 'create') {
        const res = await createClient({
          client: p.xuiClientPayload,
          inboundIds: p.inboundIds,
        });
        if (!res?.success) {
          showError(res?.msg || 'Не удалось создать клиента в 3x-UI.');
          return false;
        }
      } else {
        const origEmail = p.originalEmail || String(p.xuiClientPayload.email || '');
        const upd = await updateClient(origEmail, p.xuiClientPayload);
        if (!upd?.success) {
          showError(upd?.msg || 'Не удалось обновить параметры клиента в 3x-UI.');
          return false;
        }
        const nextEmail = String(p.xuiClientPayload.email || origEmail).trim() || origEmail;
        const prevSet = new Set(p.originalInboundIds);
        const nextSet = new Set(p.inboundIds);
        const toAttach = [...nextSet].filter((id) => !prevSet.has(id));
        const toDetach = [...prevSet].filter((id) => !nextSet.has(id));
        if (toAttach.length > 0) {
          const r = await attachInbounds(nextEmail, toAttach);
          if (!r?.success) {
            showError(r?.msg || 'Не удалось привязать входящие.');
            return false;
          }
        }
        if (toDetach.length > 0) {
          const r = await detachInbounds(nextEmail, toDetach);
          if (!r?.success) {
            showError(r?.msg || 'Не удалось отвязать входящие.');
            return false;
          }
        }
      }

      const saveRes = await HttpUtil.post<DashboardData>(
        API_URL,
        {
          action: 'save_client',
          subId: p.subId,
          config: p.jsonConfig,
          stateRevision: dash.stateRevision,
        },
        JSON_OPTS,
      );
      if (!saveRes.success || !saveRes.obj) {
        showError(saveRes.msg || 'Клиент сохранён в 3x-UI, но не удалось сохранить его JSON.');
        await Promise.all([refreshXuiClients(), loadAll()]);
        return false;
      }
      applyDashboard(saveRes.obj, false);
      await refreshXuiClients();
      const msgText =
        p.mode === 'create'
          ? `JSON-клиент «${String(p.xuiClientPayload.email)}» создан`
          : `Клиент «${String(p.xuiClientPayload.email)}» и его JSON обновлены`;
      setNotice({ type: 'success', text: msgText });
      messageApi.success(msgText);
      return true;
    } finally {
      setBusy(false);
    }
  }

  async function openEditXuiClient(email: string) {
    const row = xuiByEmail.get(email);
    const id = ++formSeq.current;
    const full = await hydrate(email, true).catch(() => null);
    if (id !== formSeq.current) return;
    if (!full) {
      messageApi.error('Не удалось загрузить параметры клиента');
      return;
    }
    setClientFormSession({
      id,
      mode: 'edit',
      client: row ? { ...row, ...full.client } : (full.client as ClientRecord),
      attachedIds: [...full.inboundIds],
      externalLinks: full.externalLinks,
      tunnelAllowedIPs: full.tunnelAllowedIPs,
    });
    setClientFormOpen(true);
  }

  const handleSaveXuiClient = useCallback(
    async (
      payload: Record<string, unknown> | { client: Record<string, unknown>; inboundIds: number[] },
      meta:
        | { isEdit: false; email: string; externalLinks: ExternalLinkInput[] }
        | {
            isEdit: true;
            email: string;
            attach: number[];
            detach: number[];
            externalLinks: ExternalLinkInput[];
          },
    ) => {
      if (!meta.isEdit) {
        const res = await createClient(payload);
        if (!res?.success) return res;
        if (meta.email && meta.externalLinks.length > 0) {
          const r = await setExternalLinks(meta.email, meta.externalLinks);
          if (!r?.success) return r;
        }
        messageApi.success(`Клиент «${meta.email}» создан`);
        await Promise.all([refreshXuiClients(), loadAll()]);
        return res;
      }
      const upd = await updateClient(meta.email, payload);
      if (!upd?.success) return upd;
      const rawEmail = (payload as { email?: unknown }).email;
      const emailKey =
        typeof rawEmail === 'string' && rawEmail.trim() ? rawEmail.trim() : meta.email;
      if (meta.attach.length > 0) {
        const r = await attachInbounds(emailKey, meta.attach);
        if (!r?.success) return r;
      }
      if (meta.detach.length > 0) {
        const r = await detachInbounds(emailKey, meta.detach);
        if (!r?.success) return r;
      }
      const extRes = await setExternalLinks(emailKey, meta.externalLinks);
      if (!extRes?.success) return extRes;
      messageApi.success(`Параметры клиента «${emailKey}» обновлены`);
      await Promise.all([refreshXuiClients(), loadAll()]);
      return upd;
    },
    [
      createClient,
      updateClient,
      attachInbounds,
      detachInbounds,
      setExternalLinks,
      refreshXuiClients,
      loadAll,
      messageApi,
    ],
  );

  function handleDeleteXuiClient(email: string) {
    modalApi.confirm({
      title: `Удалить клиента «${email}»?`,
      content: 'Клиент будет удалён из 3x-UI и потеряет доступ ко всем подпискам.',
      okText: 'Удалить',
      okType: 'danger',
      cancelText: 'Отмена',
      onOk: async () => {
        const res = await removeClient(email);
        if (res?.success) {
          messageApi.success(`Клиент «${email}» удалён`);
          await loadAll();
        }
      },
    });
  }

  async function handleToggleEnable(email: string, next: boolean) {
    const row = xuiByEmail.get(email);
    if (!row) return;
    setTogglingEmail(email);
    try {
      const res = await setClientEnable(row, next);
      if (!res?.success) messageApi.error(res?.msg || 'Не удалось изменить статус');
      else await loadAll();
    } finally {
      setTogglingEmail(null);
    }
  }

  // --- Template helpers ---
  function mergedTemplate() {
    if (!section) return rawTpl;
    const obj = JSON.parse(fullTpl);
    if (!rawTpl.trim()) delete obj[section];
    else obj[section] = JSON.parse(rawTpl);
    return pretty(obj);
  }

  let tplDirty = false;
  if (savedTpl) {
    try {
      tplDirty = pretty(JSON.parse(mergedTemplate())) !== pretty(JSON.parse(savedTpl.template));
    } catch {
      tplDirty = true;
    }
  }
  const { modalHolder, confirmLeave } = useUnsavedChangesGuard({ dirty: tplDirty });

  function getTemplateText() {
    let text = '';
    try {
      text = mergedTemplate();
    } catch {
      showError('Исправьте синтаксис выделенного раздела.');
      return;
    }
    const parsed = parseJsonObject(text, 'Ошибка JSON');
    if (!parsed.ok) {
      showError(parsed.error);
      return;
    }
    if (Object.keys(parsed.value).some((k) => ['outbounds', 'remarks'].includes(k.toLowerCase()))) {
      showError('Удалите outbounds и remarks из общего шаблона — ими управляют вкладки выше.');
      return;
    }
    return text;
  }

  function switchSection(next: string) {
    const text = getTemplateText();
    if (!text) return;
    setNotice(undefined);
    setFullTpl(text);
    setSection(next);
    setRawTpl(next ? (pretty(JSON.parse(text)[next]) ?? '') : text);
  }

  async function actTemplate(action: 'read' | 'check' | 'save' | 'restore') {
    const template = action === 'save' || action === 'check' ? getTemplateText() : '';
    if (template === undefined) return;
    setBusy(true);
    setNotice(undefined);
    const m = await HttpUtil.post<TemplateModel>(
      API_URL,
      { action, profile: { revision: savedTpl?.revision, template } },
      JSON_OPTS,
    );
    setBusy(false);
    if (!m.success || !m.obj?.template) {
      showError(m.msg || 'Не удалось обновить шаблон.');
      return;
    }
    if (action !== 'check') resetTemplate(m.obj);
    if (action !== 'read') {
      setNotice({ type: 'success', text: m.msg });
      messageApi.success(m.msg);
    }
  }

  // --- Dashboard state mutations ---
  async function mutateState(payload: Record<string, unknown>): Promise<boolean> {
    if (!dash) return false;
    setBusy(true);
    setNotice(undefined);
    const res = await HttpUtil.post<DashboardData>(
      API_URL,
      { ...payload, stateRevision: dash.stateRevision },
      JSON_OPTS,
    );
    setBusy(false);
    if (!res.success || !res.obj) {
      showError(res.msg || 'Не удалось сохранить изменения.');
      return false;
    }
    applyDashboard(res.obj, false);
    if (res.msg) {
      setNotice({ type: 'success', text: res.msg });
      messageApi.success(res.msg);
    }
    return true;
  }

  async function handleResetClient(subId: string) {
    return mutateState({ action: 'reset_client', subId });
  }

  async function handleSaveExtra(
    extra: ExtraProfile,
    originalId?: string,
    assignSubIds?: string[],
    assignMode?: 'all' | 'selected' | 'none',
  ) {
    return mutateState({ action: 'save_extra', extra, originalId, assignSubIds, assignMode });
  }

  function openEditCatalogItem(record: ExtraProfile) {
    const nonSys = record.outbounds.filter(
      (o) => o.protocol !== 'freedom' && o.protocol !== 'blackhole',
    );
    if (record.balancer || nonSys.length > 1) {
      setEditingExtra(record);
      setExtraDrawerOpen(true);
    } else {
      setEditingSingleOutbound(record);
      setSingleOutboundOpen(true);
    }
  }

  async function handleDeleteExtra(id: string) {
    await mutateState({ action: 'delete_extra', id });
  }

  async function handleSaveAuto() {
    if (!autoDraft) return;
    await mutateState({ action: 'save_auto', autoBalancer: autoDraft });
  }

  async function handleRestoreState() {
    await mutateState({ action: 'restore_state' });
  }

  async function handlePreviewClient(subId: string) {
    setBusy(true);
    setNotice(undefined);
    const res = await HttpUtil.post<ClientPreviewData>(
      API_URL,
      { action: 'preview_client', subId },
      JSON_OPTS,
    );
    setBusy(false);
    if (!res.success || !res.obj) {
      showError(res.msg || 'Не удалось собрать предпросмотр.');
      return;
    }
    setPreviewData(res.obj);
  }

  // --- Derived lists ---
  const filteredClients = useMemo(() => {
    const list = dash?.clients ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((c) => {
      if (filterMode === 'custom' && !c.customized) return false;
      if (filterMode === 'default' && c.customized) return false;
      if (!q) return true;
      return (
        c.email.toLowerCase().includes(q) ||
        c.subId.toLowerCase().includes(q) ||
        c.groupName.toLowerCase().includes(q) ||
        c.effectiveItems.some((it) => it.remarks.toLowerCase().includes(q))
      );
    });
  }, [dash, search, filterMode]);

  const customizedCount = useMemo(
    () => (dash?.clients ?? []).filter((c) => c.customized).length,
    [dash],
  );

  const autoNodeOptions = useMemo(() => {
    const baseOpts = (dash?.baseInbounds ?? []).map((ib) => ({
      value: ib.remark,
      label: `[3x-UI] ${ib.remark}`,
    }));
    const extraOpts = (dash?.state.extras ?? [])
      .filter((e) => !e.balancer)
      .map((e) => ({
        value: e.remarks,
        label: `[Каталог] ${e.remarks}`,
      }));
    const opts = [...baseOpts, ...extraOpts];
    for (const m of autoDraft?.members ?? []) {
      if (m.match && !opts.some((o) => o.value === m.match)) {
        opts.push({ value: m.match, label: m.match });
      }
    }
    return opts;
  }, [dash, autoDraft]);

  const clientColumns: TableColumnsType<JsonClientSummary> = [
    {
      title: 'Вкл',
      key: 'enable',
      width: 60,
      align: 'center',
      render: (_, record) => {
        const live = xuiByEmail.get(record.email);
        const enabled = live ? live.enable !== false : record.enable;
        return (
          <Switch
            size="small"
            checked={enabled}
            loading={togglingEmail === record.email}
            disabled={!live}
            onChange={(checked) => handleToggleEnable(record.email, checked)}
          />
        );
      },
    },
    {
      title: 'Клиент',
      dataIndex: 'email',
      key: 'email',
      width: 210,
      render: (_, record) => (
        <div className="jsub-client-name">
          <Space size={6} wrap>
            <Typography.Text strong>{record.email}</Typography.Text>
            {record.limitHwid > 0 && (
              <Tooltip title={`Лимит устройств (HWID): ${record.limitHwid}`}>
                <Tag color="gold" icon={<LockOutlined />} style={{ marginInlineEnd: 0 }}>
                  HWID {record.limitHwid}
                </Tag>
              </Tooltip>
            )}
          </Space>
          <span className="jsub-client-sub">{record.subId}</span>
          <Space size={4} wrap>
            {record.customized ? (
              <Tag color="processing" style={{ marginInlineEnd: 0 }}>
                Персонально
              </Tag>
            ) : (
              <Tag style={{ marginInlineEnd: 0 }}>По умолчанию</Tag>
            )}
            {record.customCount > 0 && (
              <Tag color="orange" style={{ marginInlineEnd: 0 }}>
                +{record.customCount} своих
              </Tag>
            )}
            {record.groupName && <Tag style={{ marginInlineEnd: 0 }}>{record.groupName}</Tag>}
          </Space>
        </div>
      ),
    },
    {
      title: 'Статус и скорость',
      key: 'status',
      width: 140,
      render: (_, record) => {
        const isOnline = onlineSet.has(record.email);
        const speed = clientSpeed[record.email];
        const statusBadge = isOnline ? (
          <Tag color="success">
            <Badge status="success" /> В сети
          </Tag>
        ) : (
          <Tag>Не в сети</Tag>
        );
        return <ClientStatusSpeedCell statusBadge={statusBadge} speed={speed} />;
      },
    },
    {
      title: 'Трафик',
      key: 'traffic',
      width: 165,
      render: (_, record) => {
        const live = xuiByEmail.get(record.email);
        const tr = live?.traffic;
        return (
          <ClientTrafficCell
            up={tr?.up ?? 0}
            down={tr?.down ?? 0}
            total={tr?.total ?? live?.totalGB ?? 0}
            enabled={live ? live.enable !== false : record.enable}
            trafficDiff={trafficDiff}
          />
        );
      },
    },
    {
      title: 'Срок',
      key: 'expiry',
      width: 96,
      align: 'center',
      render: (_, record) => {
        const live = xuiByEmail.get(record.email);
        const exp = live?.traffic?.expiryTime ?? live?.expiryTime ?? 0;
        const expired = exp > 0 && exp < Date.now();
        return <Tag color={expired ? 'error' : 'default'}>{formatExpiry(exp)}</Tag>;
      },
    },
    {
      title: 'Подключения JSON (по порядку)',
      key: 'effectiveItems',
      render: (_, record) => (
        <div className="jsub-pills">
          {record.effectiveItems.map((it, idx) => (
            <Tag key={it.key} color={ITEM_TAG_COLORS[it.type] || 'default'}>
              {idx + 1}. {it.remarks}
            </Tag>
          ))}
        </div>
      ),
    },
    {
      title: 'Действия',
      key: 'actions',
      width: 265,
      align: 'right',
      render: (_, record) => (
        <Space size={4} wrap>
          <Tooltip title="Редактор клиента: параметры, JSON-аутбаунды, подписи Happ и сырой JSON">
            <Button
              size="small"
              type="primary"
              icon={<PartitionOutlined />}
              onClick={() => void openUnifiedEditClient(record, 'outbounds')}
            >
              Редактор JSON
            </Button>
          </Tooltip>
          <Tooltip title="Открыть вкладку сырого JSON этого клиента">
            <Button
              size="small"
              icon={<CodeOutlined />}
              onClick={() => void openUnifiedEditClient(record, 'raw')}
            />
          </Tooltip>
          <Tooltip title="Предпросмотр итогового JSON и тест Xray">
            <Button
              size="small"
              icon={<EyeOutlined />}
              onClick={() => handlePreviewClient(record.subId)}
            />
          </Tooltip>
          <Tooltip title="Скопировать JSON-ссылку">
            <Button
              size="small"
              icon={<CopyOutlined />}
              onClick={() =>
                copyText(
                  `${dash?.subJsonURI || ''}${record.subId}`,
                  `JSON-ссылка ${record.email} скопирована`,
                )
              }
            />
          </Tooltip>
          <Tooltip title="Удалить клиента">
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              onClick={() => handleDeleteXuiClient(record.email)}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  const extraColumns: TableColumnsType<ExtraProfile> = [
    {
      title: 'Аутбаунд / Профиль',
      dataIndex: 'remarks',
      key: 'remarks',
      render: (_, record) => (
        <Space orientation="vertical" size={2}>
          <Typography.Text strong>{record.remarks}</Typography.Text>
          <Space size={4} wrap>
            <Typography.Text type="secondary" code style={{ fontSize: 11 }}>
              {record.id}
            </Typography.Text>
            {record.serverDescription && (
              <Tag color="geekblue" style={{ fontSize: 11, marginInlineEnd: 0 }}>
                Happ: {record.serverDescription}
              </Tag>
            )}
          </Space>
        </Space>
      ),
    },
    {
      title: 'Тип / аутбаунды',
      key: 'type',
      render: (_, record) => (
        <Space wrap>
          <Tag color={record.balancer ? 'purple' : 'cyan'}>
            {record.balancer
              ? 'Балансер'
              : String((record.outbounds?.[0]?.protocol as string | undefined) || 'custom')}
          </Tag>
          <Tag>{record.outbounds.length} outbounds</Tag>
        </Space>
      ),
    },
    {
      title: 'Позиция',
      dataIndex: 'position',
      key: 'position',
      render: (pos: string | undefined) => {
        if (pos === 'top') return <Tag>Вверху</Tag>;
        if (pos?.startsWith('pos:')) return <Tag color="geekblue">Позиция #{pos.slice(4)}</Tag>;
        if (pos?.startsWith('after:')) return <Tag>После: {pos.slice(6)}</Tag>;
        return <Tag>Внизу</Tag>;
      },
    },
    {
      title: 'Статус',
      key: 'status',
      render: (_, record) => {
        const usedBy = (dash?.clients ?? []).filter((c) =>
          c.effectiveItems.some((it) => it.key === `extra:${record.id}`),
        ).length;
        return (
          <Space wrap>
            <Tag color={record.enabled ? 'success' : 'default'}>
              {record.enabled ? 'Включён' : 'Выключен'}
            </Tag>
            {record.defaultForNew && <Tag color="blue">Для новых</Tag>}
            <Tag color="geekblue">У {usedBy} клиентов</Tag>
          </Space>
        );
      },
    },
    {
      title: 'Действия',
      key: 'actions',
      width: 190,
      align: 'right',
      render: (_, record) => (
        <Space size={6}>
          <Button
            size="small"
            icon={<EditOutlined />}
            onClick={() => openEditCatalogItem(record)}
          >
            Править
          </Button>
          <Popconfirm
            title={`Удалить профиль «${record.remarks}» из каталога?`}
            onConfirm={() => handleDeleteExtra(record.id)}
            okText="Удалить"
            cancelText="Отмена"
          >
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const pageClass = [
    'xray-page',
    'clients-page',
    'json-subs-page',
    isDark ? 'is-dark' : '',
    isUltra ? 'is-ultra' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <ConfigProvider theme={antdThemeConfig}>
      {messageContextHolder}
      {antModalContextHolder}
      {modalHolder}
      <Layout className={pageClass}>
        <AppSidebar confirmLeave={confirmLeave} />
        <Layout className="content-shell">
          <Layout.Content id="content-layout" className="content-area">
            <Spin spinning={busy} delay={200}>
              <Row gutter={[isMobile ? 8 : 16, isMobile ? 8 : 12]}>
                <Col xs={12} sm={6}>
                  <Card hoverable className="jsub-stats-card">
                    <Statistic
                      title="Клиенты JSON"
                      value={dash?.clients.length ?? 0}
                      suffix={onlineSet.size > 0 ? `(${onlineSet.size} в сети)` : ''}
                      prefix={<TeamOutlined />}
                    />
                  </Card>
                </Col>
                <Col xs={12} sm={6}>
                  <Card hoverable className="jsub-stats-card">
                    <Statistic
                      title="Базовые 3x-UI"
                      value={dash?.baseInbounds.length ?? 0}
                      prefix={<PartitionOutlined />}
                    />
                  </Card>
                </Col>
                <Col xs={12} sm={6}>
                  <Card hoverable className="jsub-stats-card">
                    <Statistic
                      title="Доп. аутбаунды"
                      value={dash?.state.extras.length ?? 0}
                      suffix={dash?.state.autoBalancer.enabled ? '+ Авто' : ''}
                      prefix={<ThunderboltOutlined />}
                    />
                  </Card>
                </Col>
                <Col xs={12} sm={6}>
                  <Card hoverable className="jsub-stats-card">
                    <Statistic title="Персональные клиенты" value={customizedCount} />
                  </Card>
                </Col>

                {notice && (
                  <Col span={24}>
                    <Alert
                      showIcon
                      closable
                      onClose={() => setNotice(undefined)}
                      type={notice.type}
                      title={notice.text}
                    />
                  </Col>
                )}

                <Col span={24}>
                  <Card hoverable>
                    <Tabs
                      activeKey={activeTab}
                      onChange={setActiveTab}
                      tabBarExtraContent={
                        <Space>
                          {dash?.stateBackup === 'yes' && activeTab !== 'template' && (
                            <Popconfirm
                              title="Откатить настройки клиентов и доп. аутбаундов к предыдущей версии?"
                              onConfirm={handleRestoreState}
                              okText="Откатить"
                              cancelText="Отмена"
                            >
                              <Button size="small" icon={<UndoOutlined />} disabled={busy}>
                                Откатить
                              </Button>
                            </Popconfirm>
                          )}
                          <Button
                            size="small"
                            icon={<ReloadOutlined />}
                            onClick={() => {
                              void loadAll();
                              void refreshXuiClients();
                            }}
                            disabled={busy}
                          >
                            Обновить
                          </Button>
                        </Space>
                      }
                      items={[
                        {
                          key: 'clients',
                          label: (
                            <Space size={6}>
                              <TeamOutlined />
                              <span>Клиенты ({dash?.clients.length ?? 0})</span>
                            </Space>
                          ),
                          children: (
                            <>
                              <div className="jsub-toolbar">
                                <Space wrap>
                                  <Button
                                    type="primary"
                                    icon={<UserAddOutlined />}
                                    onClick={openCreateClient}
                                  >
                                    Создать клиента
                                  </Button>
                                  <Input.Search
                                    allowClear
                                    placeholder="Поиск клиента, sub_id или подключения..."
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    style={{ width: isMobile ? '100%' : 280 }}
                                  />
                                  <Segmented
                                    value={filterMode}
                                    onChange={(v) =>
                                      setFilterMode(v as 'all' | 'custom' | 'default')
                                    }
                                    options={[
                                      { label: 'Все', value: 'all' },
                                      { label: `Персональные (${customizedCount})`, value: 'custom' },
                                      { label: 'По умолчанию', value: 'default' },
                                    ]}
                                  />
                                </Space>
                              </div>
                              <Table
                                rowKey="subId"
                                size="middle"
                                dataSource={filteredClients}
                                columns={clientColumns}
                                pagination={false}
                                scroll={{ x: 1120 }}
                              />
                            </>
                          ),
                        },
                        {
                          key: 'catalog',
                          label: (
                            <Space size={6}>
                              <PartitionOutlined />
                              <span>
                                Аутбаунды и Автовыбор ({dash?.state.extras.length ?? 0})
                              </span>
                            </Space>
                          ),
                          children: (
                            <Space orientation="vertical" size="large" style={{ width: '100%' }}>
                              {autoDraft && (
                                <Card
                                  size="small"
                                  title={
                                    <Space>
                                      <ThunderboltOutlined />
                                      <span>Автовыбор (приоритетный балансер)</span>
                                      <Switch
                                        checked={autoDraft.enabled}
                                        onChange={(checked) =>
                                          setAutoDraft({ ...autoDraft, enabled: checked })
                                        }
                                      />
                                    </Space>
                                  }
                                  extra={
                                    <Button
                                      type="primary"
                                      size="small"
                                      onClick={handleSaveAuto}
                                      disabled={busy}
                                    >
                                      Проверить и сохранить Автовыбор
                                    </Button>
                                  }
                                >
                                  <p className="jsub-section-caption">
                                    Автоматически собирает выбранные базовые ноды 3x-UI в балансер{' '}
                                    <code>leastLoad</code>. Чем меньше <code>cost</code>, тем выше
                                    приоритет (1 → основной, 100 → резерв 1, 10000 → резерв 2).
                                  </p>
                                  <Row gutter={[12, 12]} style={{ marginBottom: 12 }}>
                                    <Col xs={24} sm={6}>
                                      <Typography.Text type="secondary">Название</Typography.Text>
                                      <Input
                                        value={autoDraft.remarks}
                                        onChange={(e) =>
                                          setAutoDraft({ ...autoDraft, remarks: e.target.value })
                                        }
                                      />
                                    </Col>
                                    <Col xs={24} sm={6}>
                                      <Typography.Text type="secondary">
                                        Подпись в Happ (meta, до 30)
                                      </Typography.Text>
                                      <Input
                                        maxLength={60}
                                        placeholder="Не пингуется, но работает"
                                        value={autoDraft.serverDescription || ''}
                                        onChange={(e) =>
                                          setAutoDraft({
                                            ...autoDraft,
                                            serverDescription: e.target.value,
                                          })
                                        }
                                      />
                                    </Col>
                                    <Col xs={24} sm={5}>
                                      <Typography.Text type="secondary">Probe URL</Typography.Text>
                                      <Input
                                        value={autoDraft.probeURL}
                                        onChange={(e) =>
                                          setAutoDraft({ ...autoDraft, probeURL: e.target.value })
                                        }
                                      />
                                    </Col>
                                    <Col xs={8} sm={2}>
                                      <Typography.Text type="secondary">Интервал</Typography.Text>
                                      <Input
                                        value={autoDraft.probeInterval}
                                        onChange={(e) =>
                                          setAutoDraft({
                                            ...autoDraft,
                                            probeInterval: e.target.value,
                                          })
                                        }
                                      />
                                    </Col>
                                    <Col xs={8} sm={2}>
                                      <Typography.Text type="secondary">maxRTT</Typography.Text>
                                      <Input
                                        value={autoDraft.maxRTT}
                                        onChange={(e) =>
                                          setAutoDraft({ ...autoDraft, maxRTT: e.target.value })
                                        }
                                      />
                                    </Col>
                                    <Col xs={8} sm={3}>
                                      <Typography.Text type="secondary">Fallback</Typography.Text>
                                      <Input
                                        value={autoDraft.fallbackTag}
                                        onChange={(e) =>
                                          setAutoDraft({
                                            ...autoDraft,
                                            fallbackTag: e.target.value,
                                          })
                                        }
                                      />
                                    </Col>
                                  </Row>

                                  {autoDraft.members.map((m, idx) => (
                                    <div key={`${m.tag}-${idx}`} className="jsub-member-row">
                                      <Select
                                        showSearch
                                        style={{ width: '100%' }}
                                        placeholder="Выберите ноду (3x-UI или из каталога)"
                                        value={m.match || undefined}
                                        options={autoNodeOptions}
                                        onChange={(val) => {
                                          const members = [...autoDraft.members];
                                          members[idx] = { ...m, match: val };
                                          setAutoDraft({ ...autoDraft, members });
                                        }}
                                      />
                                      <Input
                                        prefix="Tag:"
                                        value={m.tag}
                                        onChange={(e) => {
                                          const members = [...autoDraft.members];
                                          members[idx] = { ...m, tag: e.target.value };
                                          setAutoDraft({ ...autoDraft, members });
                                        }}
                                      />
                                      <InputNumber
                                        style={{ width: '100%' }}
                                        min={0.000001}
                                        value={m.cost}
                                        prefix="Cost:"
                                        onChange={(val) => {
                                          const members = [...autoDraft.members];
                                          members[idx] = { ...m, cost: Number(val ?? 1) };
                                          setAutoDraft({ ...autoDraft, members });
                                        }}
                                      />
                                      <Button
                                        danger
                                        size="small"
                                        icon={<DeleteOutlined />}
                                        disabled={autoDraft.members.length <= 2}
                                        onClick={() =>
                                          setAutoDraft({
                                            ...autoDraft,
                                            members: autoDraft.members.filter((_, i) => i !== idx),
                                          })
                                        }
                                      />
                                    </div>
                                  ))}
                                  <Button
                                    size="small"
                                    type="dashed"
                                    icon={<PlusOutlined />}
                                    onClick={() =>
                                      setAutoDraft({
                                        ...autoDraft,
                                        members: [
                                          ...autoDraft.members,
                                          {
                                            match: '',
                                            tag: `auto-${autoDraft.members.length + 1}`,
                                            cost: 100000,
                                          },
                                        ],
                                      })
                                    }
                                  >
                                    Добавить участника
                                  </Button>
                                </Card>
                              )}

                              <div>
                                <div className="jsub-toolbar">
                                  <div>
                                    <Typography.Title level={5} style={{ margin: 0 }}>
                                      Отдельные аутбаунды и профили
                                    </Typography.Title>
                                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                      «Новый аутбаунд» сразу генерирует UUID, ShortId и SpiderX и
                                      позволяет править параметры или JSON; «Импорт / Балансер» —
                                      для сложных мульти-аутбаунд конфигов.
                                    </Typography.Text>
                                  </div>
                                  <Space wrap>
                                    <Button
                                      type="primary"
                                      icon={<PlusOutlined />}
                                      onClick={() => {
                                        setEditingSingleOutbound(null);
                                        setSingleOutboundOpen(true);
                                      }}
                                    >
                                      Новый аутбаунд
                                    </Button>
                                    <Button
                                      icon={<ImportOutlined />}
                                      onClick={() => {
                                        setEditingExtra(null);
                                        setExtraDrawerOpen(true);
                                      }}
                                    >
                                      Импорт / Балансер
                                    </Button>
                                  </Space>
                                </div>
                                <Table
                                  rowKey="id"
                                  size="middle"
                                  dataSource={dash?.state.extras ?? []}
                                  columns={extraColumns}
                                  pagination={false}
                                  scroll={{ x: 720 }}
                                />
                              </div>
                            </Space>
                          ),
                        },
                        {
                          key: 'template',
                          label: (
                            <Space size={6}>
                              <CodeOutlined />
                              <span>Общий шаблон JSON</span>
                              {tplDirty && <Badge status="warning" />}
                            </Space>
                          ),
                          children: (
                            <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
                              <Space wrap>
                                <Button
                                  type="primary"
                                  disabled={!tplDirty || busy}
                                  onClick={() => actTemplate('save')}
                                >
                                  Проверить и сохранить
                                </Button>
                                <Button
                                  disabled={busy || !savedTpl}
                                  onClick={() => actTemplate('check')}
                                >
                                  Проверить в Xray
                                </Button>
                                <Button
                                  disabled={busy || !savedTpl}
                                  onClick={() => {
                                    try {
                                      setRawTpl(pretty(JSON.parse(rawTpl)));
                                      setNotice(undefined);
                                    } catch {
                                      showError('Исправьте синтаксис JSON.');
                                    }
                                  }}
                                >
                                  Форматировать
                                </Button>
                                <Button
                                  disabled={!tplDirty || busy}
                                  onClick={() => savedTpl && resetTemplate(savedTpl)}
                                >
                                  Отменить правки
                                </Button>
                                <Popconfirm
                                  title="Восстановить предыдущий общий шаблон для всех клиентов?"
                                  onConfirm={() => actTemplate('restore')}
                                  okText="Восстановить"
                                  cancelText="Отмена"
                                >
                                  <Button disabled={busy || savedTpl?.backup !== 'yes'}>
                                    Предыдущая версия
                                  </Button>
                                </Popconfirm>
                                {tplDirty && (
                                  <Typography.Text type="warning">Не сохранено</Typography.Text>
                                )}
                              </Space>

                              <div className="advanced-meta">
                                <h4>Общий шаблон JSON (маршрутизация, DNS, входящие)</h4>
                                <p>
                                  Применяется ко всем подключениям и доп. профилям при обновлении
                                  подписки. Поля outbounds и remarks подставляются отдельно. Base64
                                  не меняется.
                                </p>
                              </div>

                              <Radio.Group
                                disabled={busy || !savedTpl}
                                buttonStyle="solid"
                                value={section}
                                size={isMobile ? 'small' : 'middle'}
                                onChange={(e) => switchSection(e.target.value)}
                              >
                                {TEMPLATE_SECTIONS.map(([key, label]) => (
                                  <Radio.Button value={key} key={key}>
                                    {label}
                                  </Radio.Button>
                                ))}
                              </Radio.Group>
                              <JsonEditor
                                key={section}
                                value={rawTpl}
                                onChange={(v) => {
                                  setRawTpl(v);
                                  setNotice(undefined);
                                }}
                                minHeight="420px"
                                maxHeight="68vh"
                                readOnly={busy}
                              />
                            </Space>
                          ),
                        },
                      ]}
                    />
                  </Card>
                </Col>
              </Row>
            </Spin>
          </Layout.Content>
        </Layout>
      </Layout>

      {dash && (
        <>
          <JsonClientModal
            open={jsonClientModal.open}
            mode={jsonClientModal.mode}
            initialTab={jsonClientModal.initialTab}
            jsonClient={jsonClientModal.jsonClient}
            xuiClient={jsonClientModal.xuiClient}
            attachedInboundIds={jsonClientModal.attachedInboundIds}
            xuiInbounds={xuiInbounds}
            baseInbounds={dash.baseInbounds}
            autoBalancer={dash.state.autoBalancer}
            extras={dash.state.extras}
            groups={allGroups}
            saving={busy}
            onClose={() => setJsonClientModal((prev) => ({ ...prev, open: false }))}
            onSave={handleSaveUnifiedClient}
            onResetJson={handleResetClient}
            onResetTraffic={async (c) => {
              const res = await resetTraffic(c);
              if (res?.success) {
                messageApi.success(`Трафик «${c.email}» сброшен`);
                await refreshXuiClients();
              }
            }}
            onOpenAdvancedXui={(email) => void openEditXuiClient(email)}
          />
          <SingleOutboundModal
            open={singleOutboundOpen}
            mode="catalog"
            initial={editingSingleOutbound}
            baseInbounds={dash.baseInbounds}
            clients={dash.clients}
            saving={busy}
            onClose={() => {
              setSingleOutboundOpen(false);
              setEditingSingleOutbound(null);
            }}
            onSave={handleSaveExtra}
          />
          <ExtraProfileDrawer
            open={extraDrawerOpen}
            mode="catalog"
            initial={editingExtra}
            baseInbounds={dash.baseInbounds}
            saving={busy}
            onClose={() => setExtraDrawerOpen(false)}
            onSave={handleSaveExtra}
          />
        </>
      )}

      <LazyMount when={clientFormOpen}>
        <ClientFormModal
          key={clientFormSession.id}
          open={clientFormOpen}
          mode={clientFormSession.mode}
          client={clientFormSession.client}
          attachedIds={clientFormSession.attachedIds}
          attachedExternalLinks={clientFormSession.externalLinks}
          tunnelAllowedIPs={clientFormSession.tunnelAllowedIPs}
          inbounds={xuiInbounds}
          tgBotEnable={tgBotEnable}
          groups={allGroups}
          save={handleSaveXuiClient}
          resetTraffic={resetTraffic}
          onOpenChange={setClientFormOpen}
        />
      </LazyMount>

      <PreviewModal
        open={Boolean(previewData)}
        data={previewData}
        onClose={() => setPreviewData(null)}
        onCopy={(txt) => copyText(txt, 'Итоговый JSON скопирован')}
      />
    </ConfigProvider>
  );
}
