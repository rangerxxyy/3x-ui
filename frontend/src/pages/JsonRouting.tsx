import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Popconfirm,
  Radio,
  Row,
  Segmented,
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
  LockOutlined,
  PartitionOutlined,
  PlusOutlined,
  ReloadOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import { useTheme } from '@/hooks/useTheme';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import AppSidebar from '@/layouts/AppSidebar';
import { JsonEditor } from '@/components/form';
import { parseJsonObject } from '@/lib/xray/json-error';
import { HttpUtil } from '@/utils';
import { setMessageInstance } from '@/utils/messageBus';
import ClientConfigDrawer from './json-routing/ClientConfigDrawer';
import ExtraProfileDrawer from './json-routing/ExtraProfileDrawer';
import PreviewModal from './json-routing/PreviewModal';
import type {
  AutoBalancerSpec,
  ClientOverride,
  ClientPreviewData,
  DashboardData,
  ExtraProfile,
  JsonClientSummary,
  TemplateModel,
} from './json-routing/types';
import './xray/XrayPage.css';
import './json-routing/JsonRouting.css';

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

export default function JsonRouting() {
  const { isDark, isUltra, antdThemeConfig } = useTheme();
  const { isMobile } = useMediaQuery();
  const [messageApi, messageContextHolder] = message.useMessage();
  useEffect(() => {
    setMessageInstance(messageApi);
  }, [messageApi]);

  const [activeTab, setActiveTab] = useState('clients');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'error' | 'success'; text: string }>();

  // --- Dashboard (clients + catalog + autoBalancer) ---
  const [dash, setDash] = useState<DashboardData>();
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'custom' | 'default'>('all');
  const [editingClient, setEditingClient] = useState<JsonClientSummary | null>(null);
  const [extraDrawerOpen, setExtraDrawerOpen] = useState(false);
  const [editingExtra, setEditingExtra] = useState<ExtraProfile | null>(null);
  const [previewData, setPreviewData] = useState<ClientPreviewData | null>(null);
  const [autoDraft, setAutoDraft] = useState<AutoBalancerSpec | null>(null);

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

  function applyDashboard(d: DashboardData) {
    setDash(d);
    setAutoDraft(structuredClone(d.state.autoBalancer));
  }

  const loadAll = useCallback(async () => {
    setBusy(true);
    setNotice(undefined);
    const [dRes, tRes] = await Promise.all([
      HttpUtil.post<DashboardData>(API_URL, { action: 'dashboard' }, JSON_OPTS),
      HttpUtil.post<TemplateModel>(API_URL, { action: 'read' }, JSON_OPTS),
    ]);
    setBusy(false);
    if (dRes.success && dRes.obj) {
      applyDashboard(dRes.obj);
    } else if (dRes.msg) {
      showError(dRes.msg);
    }
    if (tRes.success && tRes.obj?.template) {
      resetTemplate(tRes.obj);
    } else if (!dRes.success) {
      showError(tRes.msg || 'Не удалось загрузить данные JSON-подписок.');
    }
  }, []);

  useEffect(() => {
    if (!started.current) {
      started.current = true;
      void loadAll();
    }
  }, [loadAll]);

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
    if (action !== 'read') setNotice({ type: 'success', text: m.msg });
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
    applyDashboard(res.obj);
    if (res.msg) {
      setNotice({ type: 'success', text: res.msg });
      messageApi.success(res.msg);
    }
    return true;
  }

  async function handleSaveClient(subId: string, config: ClientOverride) {
    return mutateState({ action: 'save_client', subId, config });
  }

  async function handleResetClient(subId: string) {
    return mutateState({ action: 'reset_client', subId });
  }

  async function handleSaveExtra(extra: ExtraProfile, originalId?: string) {
    return mutateState({ action: 'save_extra', extra, originalId });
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

  const clientColumns: TableColumnsType<JsonClientSummary> = [
    {
      title: 'Клиент',
      dataIndex: 'email',
      key: 'email',
      width: 220,
      render: (_, record) => (
        <Space orientation="vertical" size={2}>
          <Space size={6} wrap>
            <Badge status={record.enable ? 'success' : 'default'} />
            <Typography.Text strong>{record.email}</Typography.Text>
            {record.limitHwid > 0 && (
              <Tooltip title={`Лимит устройств (HWID): ${record.limitHwid}`}>
                <Tag color="gold" icon={<LockOutlined />}>
                  HWID {record.limitHwid}
                </Tag>
              </Tooltip>
            )}
          </Space>
          <Space size={4} wrap>
            {record.customized ? (
              <Tag color="processing">Персонально</Tag>
            ) : (
              <Tag>По умолчанию</Tag>
            )}
            {record.customCount > 0 && <Tag color="orange">+{record.customCount} своих</Tag>}
            {record.groupName && <Tag>{record.groupName}</Tag>}
          </Space>
        </Space>
      ),
    },
    {
      title: 'Подключения в JSON-подписке (по порядку)',
      key: 'effectiveItems',
      render: (_, record) => (
        <div className="outbound-pills">
          {record.effectiveItems.map((it, idx) => (
            <Tag key={it.key} color={ITEM_TAG_COLORS[it.type] || 'default'}>
              {idx + 1}. {it.remarks}
            </Tag>
          ))}
        </div>
      ),
    },
    {
      title: 'Кол-во',
      key: 'count',
      width: 82,
      align: 'center',
      render: (_, record) => <Tag color="geekblue">{record.effectiveItems.length}</Tag>,
    },
    {
      title: 'Действия',
      key: 'actions',
      width: 220,
      align: 'right',
      render: (_, record) => (
        <Space size={6}>
          <Button
            size="small"
            type="primary"
            icon={<EditOutlined />}
            onClick={() => setEditingClient(record)}
          >
            Настроить
          </Button>
          <Tooltip title="Предпросмотр JSON и тест Xray">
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
        </Space>
      ),
    },
  ];

  const extraColumns: TableColumnsType<ExtraProfile> = [
    {
      title: 'Профиль',
      dataIndex: 'remarks',
      key: 'remarks',
      render: (_, record) => (
        <Space orientation="vertical" size={2}>
          <Typography.Text strong>{record.remarks}</Typography.Text>
          <Typography.Text type="secondary" code style={{ fontSize: 11 }}>
            {record.id}
          </Typography.Text>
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
      width: 170,
      align: 'right',
      render: (_, record) => (
        <Space size={6}>
          <Button
            size="small"
            icon={<EditOutlined />}
            onClick={() => {
              setEditingExtra(record);
              setExtraDrawerOpen(true);
            }}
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
    'json-subs-page',
    isDark ? 'is-dark' : '',
    isUltra ? 'is-ultra' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <ConfigProvider theme={antdThemeConfig}>
      {messageContextHolder}
      {modalHolder}
      <Layout className={pageClass}>
        <AppSidebar confirmLeave={confirmLeave} />
        <Layout className="content-shell">
          <Layout.Content id="content-layout" className="content-area">
            <Spin spinning={busy} delay={200}>
              <Row gutter={[isMobile ? 8 : 16, isMobile ? 8 : 12]}>
                <Col xs={12} sm={6}>
                  <Card hoverable className="stats-card">
                    <Statistic
                      title="Клиенты JSON"
                      value={dash?.clients.length ?? 0}
                      prefix={<TeamOutlined />}
                    />
                  </Card>
                </Col>
                <Col xs={12} sm={6}>
                  <Card hoverable className="stats-card">
                    <Statistic
                      title="Базовые 3x-UI"
                      value={dash?.baseInbounds.length ?? 0}
                      prefix={<PartitionOutlined />}
                    />
                  </Card>
                </Col>
                <Col xs={12} sm={6}>
                  <Card hoverable className="stats-card">
                    <Statistic
                      title="Доп. аутбаунды"
                      value={dash?.state.extras.length ?? 0}
                      suffix={dash?.state.autoBalancer.enabled ? '+ Авто' : ''}
                      prefix={<ThunderboltOutlined />}
                    />
                  </Card>
                </Col>
                <Col xs={12} sm={6}>
                  <Card hoverable className="stats-card">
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
                            onClick={loadAll}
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
                              <div className="header-toolbar">
                                <Space wrap>
                                  <Input.Search
                                    allowClear
                                    placeholder="Поиск клиента, sub_id или подключения..."
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    style={{ width: isMobile ? '100%' : 300 }}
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
                                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                  Нажмите «Настроить» у клиента, чтобы включить/выключить любые
                                  аутбаунды, поменять их порядок или добавить персональные.
                                </Typography.Text>
                              </div>
                              <Table
                                rowKey="subId"
                                size="middle"
                                dataSource={filteredClients}
                                columns={clientColumns}
                                pagination={false}
                                scroll={{ x: 760 }}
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
                                Доп. аутбаунды и Автовыбор ({dash?.state.extras.length ?? 0})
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
                                  <p className="section-caption">
                                    Автоматически собирает выбранные базовые ноды 3x-UI в балансер{' '}
                                    <code>leastLoad</code>. Чем меньше <code>cost</code>, тем выше
                                    приоритет (1 → основной, 100 → резерв 1, 10000 → резерв 2).
                                  </p>
                                  <Row gutter={[12, 12]} style={{ marginBottom: 12 }}>
                                    <Col xs={24} sm={8}>
                                      <Typography.Text type="secondary">Название</Typography.Text>
                                      <Input
                                        value={autoDraft.remarks}
                                        onChange={(e) =>
                                          setAutoDraft({ ...autoDraft, remarks: e.target.value })
                                        }
                                      />
                                    </Col>
                                    <Col xs={24} sm={8}>
                                      <Typography.Text type="secondary">Probe URL</Typography.Text>
                                      <Input
                                        value={autoDraft.probeURL}
                                        onChange={(e) =>
                                          setAutoDraft({ ...autoDraft, probeURL: e.target.value })
                                        }
                                      />
                                    </Col>
                                    <Col xs={8} sm={3}>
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
                                    <div key={`${m.tag}-${idx}`} className="member-row">
                                      <Input
                                        addonBefore="Нода"
                                        value={m.match}
                                        onChange={(e) => {
                                          const members = [...autoDraft.members];
                                          members[idx] = { ...m, match: e.target.value };
                                          setAutoDraft({ ...autoDraft, members });
                                        }}
                                      />
                                      <Input
                                        addonBefore="Tag"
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
                                        addonBefore="Cost"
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
                                <div className="header-toolbar">
                                  <div>
                                    <Typography.Title level={5} style={{ margin: 0 }}>
                                      Каталог дополнительных профилей
                                    </Typography.Title>
                                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                      Внешние серверы и балансеры (Германия, LTE-Обход, Эстония и
                                      т.д.). Работают поверх общего шаблона маршрутизации и
                                      подключаются клиентам целиком или точечно.
                                    </Typography.Text>
                                  </div>
                                  <Button
                                    type="primary"
                                    icon={<PlusOutlined />}
                                    onClick={() => {
                                      setEditingExtra(null);
                                      setExtraDrawerOpen(true);
                                    }}
                                  >
                                    Добавить профиль
                                  </Button>
                                </div>
                                <Table
                                  rowKey="id"
                                  size="middle"
                                  dataSource={dash?.state.extras ?? []}
                                  columns={extraColumns}
                                  pagination={false}
                                  scroll={{ x: 700 }}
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

                              {savedTpl ? (
                                <>
                                  <Radio.Group
                                    disabled={busy}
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
                                </>
                              ) : (
                                !busy && (
                                  <Button onClick={() => actTemplate('read')}>
                                    Загрузить шаблон
                                  </Button>
                                )
                              )}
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
          <ClientConfigDrawer
            open={Boolean(editingClient)}
            client={editingClient}
            baseInbounds={dash.baseInbounds}
            autoBalancer={dash.state.autoBalancer}
            extras={dash.state.extras}
            saving={busy}
            onClose={() => setEditingClient(null)}
            onSave={handleSaveClient}
            onReset={handleResetClient}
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

      <PreviewModal
        open={Boolean(previewData)}
        data={previewData}
        onClose={() => setPreviewData(null)}
        onCopy={(txt) => copyText(txt, 'Итоговый JSON скопирован')}
      />
    </ConfigProvider>
  );
}
