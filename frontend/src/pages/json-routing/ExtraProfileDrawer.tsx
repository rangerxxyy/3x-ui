import { lazy, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Col,
  Collapse,
  Input,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  CodeOutlined,
  DeleteOutlined,
  EditOutlined,
  FormOutlined,
  ImportOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import { JsonEditor } from '@/components/form';
import { LazyMount } from '@/components/utility';
import { HttpUtil } from '@/utils';
import { createRandomizedOutbound } from './SingleOutboundModal';
import type { BaseInbound, ExtraProfile, ExtractedProfile } from './types';

const OutboundFormModal = lazy(() => import('@/pages/xray/outbounds/OutboundFormModal'));

interface ExtraProfileDrawerProps {
  open: boolean;
  mode: 'catalog' | 'custom';
  initial: ExtraProfile | null;
  baseInbounds: BaseInbound[];
  saving: boolean;
  onClose: () => void;
  onSave: (profile: ExtraProfile, originalId?: string) => Promise<boolean> | boolean;
}

function buildDefaultOutbounds(): Record<string, unknown>[] {
  return [
    createRandomizedOutbound('vless'),
    { protocol: 'freedom', tag: 'direct' },
    { protocol: 'blackhole', tag: 'block' },
  ];
}

const pretty = (v: unknown) => JSON.stringify(v, null, 2);

function slugifyId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 7)}`;
}

function summarizeOutbound(ob: Record<string, unknown>): string {
  const settings = (ob.settings as Record<string, unknown> | undefined) ?? {};
  const stream = (ob.streamSettings as Record<string, unknown> | undefined) ?? {};
  const addr =
    (settings.address as string | undefined) ||
    ((settings.vnext as { address?: string }[] | undefined)?.[0]?.address ?? '');
  const port =
    (settings.port as number | undefined) ||
    ((settings.vnext as { port?: number }[] | undefined)?.[0]?.port ?? '');
  const net = (stream.network as string | undefined) || '';
  const sec = (stream.security as string | undefined) || '';
  const sni =
    ((stream.realitySettings as { serverName?: string } | undefined)?.serverName ||
      (stream.tlsSettings as { serverName?: string } | undefined)?.serverName) ??
    '';
  const parts: string[] = [];
  if (addr) parts.push(port ? `${addr}:${port}` : addr);
  if (net) parts.push(net);
  if (sec && sec !== 'none') parts.push(sec);
  if (sni) parts.push(`SNI: ${sni}`);
  return parts.join(' · ') || 'Системный аутбаунд';
}

export default function ExtraProfileDrawer({
  open,
  mode,
  initial,
  baseInbounds,
  saving,
  onClose,
  onSave,
}: ExtraProfileDrawerProps) {
  const [tab, setTab] = useState<'visual' | 'json'>('visual');
  const [id, setId] = useState('');
  const [remarks, setRemarks] = useState('');
  const [serverDescription, setServerDescription] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [defaultForNew, setDefaultForNew] = useState(true);
  const [position, setPosition] = useState('bottom');
  const [outbounds, setOutbounds] = useState<Record<string, unknown>[]>([]);
  const [observatory, setObservatory] = useState<Record<string, unknown> | null>(null);
  const [burstObservatory, setBurstObservatory] = useState<Record<string, unknown> | null>(null);
  const [balancer, setBalancer] = useState<Record<string, unknown> | null>(null);
  const [bodyJson, setBodyJson] = useState('');
  const [importRaw, setImportRaw] = useState('');
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string>();

  // Nested 3x-UI native OutboundFormModal state
  const [obModalOpen, setObModalOpen] = useState(false);
  const [obEditIndex, setObEditIndex] = useState<number | null>(null);

  function syncJsonFromStructured(
    obs: Record<string, unknown>[],
    obsrv: Record<string, unknown> | null,
    bObsrv: Record<string, unknown> | null,
    bal: Record<string, unknown> | null,
  ) {
    const payload: Record<string, unknown> = { outbounds: obs };
    if (obsrv) payload.observatory = obsrv;
    if (bObsrv) payload.burstObservatory = bObsrv;
    if (bal) payload.balancer = bal;
    setBodyJson(pretty(payload));
  }

  useEffect(() => {
    if (!open) return;
    setError(undefined);
    setImportRaw('');
    setTab('visual');
    if (initial) {
      setId(initial.id);
      setRemarks(initial.remarks);
      setServerDescription(initial.serverDescription || '');
      setEnabled(initial.enabled);
      setDefaultForNew(initial.defaultForNew ?? true);
      setPosition(initial.position || 'bottom');
      const obs = structuredClone(initial.outbounds);
      const o1 = initial.observatory ?? null;
      const o2 = initial.burstObservatory ?? null;
      const b = initial.balancer ?? null;
      setOutbounds(obs);
      setObservatory(o1);
      setBurstObservatory(o2);
      setBalancer(b);
      syncJsonFromStructured(obs, o1, o2, b);
    } else {
      const obs = buildDefaultOutbounds();
      setId(slugifyId(mode === 'custom' ? 'custom' : 'node'));
      setRemarks('');
      setServerDescription('');
      setEnabled(true);
      setDefaultForNew(true);
      setPosition('bottom');
      setOutbounds(obs);
      setObservatory(null);
      setBurstObservatory(null);
      setBalancer(null);
      syncJsonFromStructured(obs, null, null, null);
    }
  }, [open, initial, mode]);

  const positionOptions = useMemo(() => {
    const opts = [
      { value: 'top', label: 'Вверху (после Автовыбора)' },
      ...baseInbounds.map((ib) => ({
        value: `after:${ib.remark}`,
        label: `После «${ib.remark}»`,
      })),
      { value: 'bottom', label: 'В самом низу' },
    ];
    if (position && !opts.some((o) => o.value === position)) {
      opts.push({ value: position, label: position });
    }
    return opts;
  }, [baseInbounds, position]);

  function applyJsonTextToStructured(text: string): boolean {
    try {
      const val = JSON.parse(text);
      const obj = Array.isArray(val) ? { outbounds: val } : (val as Record<string, unknown>);
      if (!obj || typeof obj !== 'object' || !Array.isArray(obj.outbounds)) {
        setError('JSON должен содержать массив "outbounds".');
        return false;
      }
      setOutbounds(obj.outbounds as Record<string, unknown>[]);
      setObservatory((obj.observatory as Record<string, unknown> | null | undefined) ?? null);
      setBurstObservatory(
        (obj.burstObservatory as Record<string, unknown> | null | undefined) ?? null,
      );
      setBalancer((obj.balancer as Record<string, unknown> | null | undefined) ?? null);
      setError(undefined);
      return true;
    } catch {
      setError('Исправьте синтаксис JSON перед переключением на визуальную форму.');
      return false;
    }
  }

  function handleTabChange(next: string) {
    const nextTab = next as 'visual' | 'json';
    if (tab === 'json' && nextTab === 'visual') {
      if (!applyJsonTextToStructured(bodyJson)) return;
    } else if (tab === 'visual' && nextTab === 'json') {
      syncJsonFromStructured(outbounds, observatory, burstObservatory, balancer);
    }
    setTab(nextTab);
  }

  function handleOutboundModalConfirm(nextOb: Record<string, unknown>) {
    const next = [...outbounds];
    if (obEditIndex !== null && obEditIndex >= 0 && obEditIndex < next.length) {
      next[obEditIndex] = nextOb;
    } else {
      // Insert before system direct/block outbounds so primary proxy stays first
      const sysIdx = next.findIndex((o) => o.tag === 'direct' || o.tag === 'block');
      if (sysIdx >= 0) next.splice(sysIdx, 0, nextOb);
      else next.push(nextOb);
    }
    setOutbounds(next);
    syncJsonFromStructured(next, observatory, burstObservatory, balancer);
    setObModalOpen(false);
    setObEditIndex(null);
  }

  function moveOutbound(idx: number, delta: -1 | 1) {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= outbounds.length) return;
    const next = [...outbounds];
    const [item] = next.splice(idx, 1);
    next.splice(nextIdx, 0, item);
    setOutbounds(next);
    syncJsonFromStructured(next, observatory, burstObservatory, balancer);
  }

  function removeOutbound(idx: number) {
    const next = outbounds.filter((_, i) => i !== idx);
    setOutbounds(next);
    syncJsonFromStructured(next, observatory, burstObservatory, balancer);
  }

  async function handleExtract() {
    if (!importRaw.trim()) {
      setError('Вставьте полный JSON-конфиг Xray для импорта.');
      return;
    }
    setImporting(true);
    setError(undefined);
    const res = await HttpUtil.post<ExtractedProfile>(
      '/panel/json-routing/profile',
      { action: 'extract_config', raw: importRaw },
      { headers: { 'Content-Type': 'application/json' }, silent: true, timeout: 25000 },
    );
    setImporting(false);
    if (!res.success || !res.obj) {
      setError(res.msg || 'Не удалось разобрать конфиг.');
      return;
    }
    if (!remarks.trim() && res.obj.remarks) setRemarks(res.obj.remarks);
    if (!serverDescription.trim() && res.obj.serverDescription) {
      setServerDescription(res.obj.serverDescription);
    }
    const obs = res.obj.outbounds;
    const o1 = res.obj.observatory ?? null;
    const o2 = res.obj.burstObservatory ?? null;
    const b = res.obj.balancer ?? null;
    setOutbounds(obs);
    setObservatory(o1);
    setBurstObservatory(o2);
    setBalancer(b);
    syncJsonFromStructured(obs, o1, o2, b);
    setImportRaw('');
  }

  async function handleSubmit() {
    setError(undefined);
    const cleanId = id.trim();
    const cleanRemarks = remarks.trim();
    if (!/^[a-zA-Z0-9_-]{1,48}$/.test(cleanId)) {
      setError('ID может содержать только латиницу, цифры, «-» и «_» (до 48 символов).');
      return;
    }
    if (!cleanRemarks) {
      setError('Укажите отображаемое название (remarks).');
      return;
    }

    let finalOutbounds = outbounds;
    let finalObs = observatory;
    let finalBurst = burstObservatory;
    let finalBal = balancer;

    if (tab === 'json') {
      try {
        const val = JSON.parse(bodyJson);
        const obj = Array.isArray(val) ? { outbounds: val } : (val as Record<string, unknown>);
        if (!obj || typeof obj !== 'object' || !Array.isArray(obj.outbounds) || !obj.outbounds.length) {
          setError('Укажите непустой массив "outbounds".');
          return;
        }
        finalOutbounds = obj.outbounds as Record<string, unknown>[];
        finalObs = (obj.observatory as Record<string, unknown> | null | undefined) ?? null;
        finalBurst = (obj.burstObservatory as Record<string, unknown> | null | undefined) ?? null;
        finalBal = (obj.balancer as Record<string, unknown> | null | undefined) ?? null;
      } catch {
        setError('Исправьте синтаксис JSON в редакторе.');
        return;
      }
    } else if (!finalOutbounds.length) {
      setError('Добавьте хотя бы один аутбаунд.');
      return;
    }

    const next: ExtraProfile = {
      id: cleanId,
      remarks: cleanRemarks,
      serverDescription: serverDescription.trim() || undefined,
      enabled,
      defaultForNew: mode === 'catalog' ? defaultForNew : undefined,
      position: mode === 'catalog' ? position : undefined,
      outbounds: finalOutbounds,
      observatory: finalObs,
      burstObservatory: finalBurst,
      balancer: finalBal,
    };
    const ok = await onSave(next, initial?.id);
    if (ok) onClose();
  }

  const existingTags = useMemo(
    () =>
      outbounds
        .filter((_, idx) => idx !== obEditIndex)
        .map((o) => String(o.tag || ''))
        .filter(Boolean),
    [outbounds, obEditIndex],
  );

  return (
    <>
      <Modal
        title={
          initial
            ? `Редактировать профиль: ${initial.remarks}`
            : mode === 'custom'
              ? 'Новый персональный аутбаунд'
              : 'Создать новый аутбаунд / профиль JSON'
        }
        open={open}
        onCancel={onClose}
        width={920}
        destroyOnHidden
        footer={
          <Space>
            <Button onClick={onClose} disabled={saving}>
              Отмена
            </Button>
            <Button type="primary" loading={saving} onClick={handleSubmit}>
              Проверить в Xray и сохранить
            </Button>
          </Space>
        }
      >
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          {error && <Alert showIcon type="error" title={error} />}

          <Row gutter={[12, 12]}>
            <Col xs={24} sm={10}>
              <Typography.Text strong>Название в подписке (remarks)</Typography.Text>
              <Input
                style={{ marginTop: 4 }}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="🇪🇪 Эстония [TCP]"
              />
            </Col>
            <Col xs={24} sm={8}>
              <Typography.Text strong>Подпись в Happ (meta, до 30)</Typography.Text>
              <Input
                style={{ marginTop: 4 }}
                value={serverDescription}
                onChange={(e) => setServerDescription(e.target.value)}
                placeholder="напр. Не пингуется, но работает"
                maxLength={60}
              />
            </Col>
            <Col xs={24} sm={6}>
              <Typography.Text strong>Технический ID</Typography.Text>
              <Input
                style={{ marginTop: 4 }}
                value={id}
                onChange={(e) => setId(e.target.value)}
                placeholder="ee-tcp"
                disabled={Boolean(initial)}
              />
            </Col>
          </Row>

          <Row gutter={[12, 12]} align="middle">
            <Col xs={12} sm={6}>
              <Space>
                <Switch checked={enabled} onChange={setEnabled} />
                <Typography.Text>Включён</Typography.Text>
              </Space>
            </Col>
            {mode === 'catalog' && (
              <>
                <Col xs={12} sm={8}>
                  <Space>
                    <Switch checked={defaultForNew} onChange={setDefaultForNew} />
                    <Typography.Text>Всем по умолчанию</Typography.Text>
                  </Space>
                </Col>
                <Col xs={24} sm={10}>
                  <Select
                    style={{ width: '100%' }}
                    value={position}
                    onChange={setPosition}
                    options={positionOptions}
                  />
                </Col>
              </>
            )}
          </Row>

          <Tabs
            activeKey={tab}
            onChange={handleTabChange}
            items={[
              {
                key: 'visual',
                label: (
                  <Space size={6}>
                    <FormOutlined />
                    <span>Конструктор аутбаундов ({outbounds.length})</span>
                  </Space>
                ),
                children: (
                  <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
                    <div className="jsub-toolbar" style={{ marginBottom: 0 }}>
                      <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                        Настраивайте протокол (VLESS, Hysteria2, Trojan, VMess, Shadowsocks), SNI,
                        Reality, TLS, FinalMask и импорт по ссылке через штатную форму 3x-UI.
                      </Typography.Text>
                      <Button
                        type="primary"
                        icon={<PlusOutlined />}
                        onClick={() => {
                          setObEditIndex(null);
                          setObModalOpen(true);
                        }}
                      >
                        Добавить аутбаунд (Форма 3x-UI)
                      </Button>
                    </div>

                    {balancer && (
                      <Alert
                        showIcon
                        type="info"
                        title={`Активен балансер «${String(balancer.tag || 'balancer')}» (${Array.isArray(balancer.selector) ? balancer.selector.length : 0} участников) — параметры балансера можно править во вкладке «JSON-редактор».`}
                      />
                    )}

                    <div className="jsub-order-list">
                      {outbounds.map((ob, idx) => {
                        const tag = String(ob.tag || `outbound-${idx + 1}`);
                        const proto = String(ob.protocol || 'unknown');
                        const isSys = proto === 'freedom' || proto === 'blackhole';
                        return (
                          <div key={`${tag}-${idx}`} className="jsub-order-row">
                            <div className="jsub-order-row-left">
                              <Tag color={isSys ? 'default' : 'blue'}>{proto}</Tag>
                              <Tag color={tag === 'proxy' ? 'green' : 'purple'}>{tag}</Tag>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div className="jsub-order-row-sub">{summarizeOutbound(ob)}</div>
                              </div>
                            </div>
                            <div className="jsub-order-row-actions">
                              <Button
                                size="small"
                                icon={<EditOutlined />}
                                onClick={() => {
                                  setObEditIndex(idx);
                                  setObModalOpen(true);
                                }}
                              >
                                Настроить
                              </Button>
                              <Tooltip title="Выше">
                                <Button
                                  size="small"
                                  icon={<ArrowUpOutlined />}
                                  disabled={idx === 0}
                                  onClick={() => moveOutbound(idx, -1)}
                                />
                              </Tooltip>
                              <Tooltip title="Ниже">
                                <Button
                                  size="small"
                                  icon={<ArrowDownOutlined />}
                                  disabled={idx === outbounds.length - 1}
                                  onClick={() => moveOutbound(idx, 1)}
                                />
                              </Tooltip>
                              <Popconfirm
                                title={`Удалить аутбаунд «${tag}»?`}
                                onConfirm={() => removeOutbound(idx)}
                                okText="Удалить"
                                cancelText="Отмена"
                              >
                                <Button size="small" danger icon={<DeleteOutlined />} />
                              </Popconfirm>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </Space>
                ),
              },
              {
                key: 'json',
                label: (
                  <Space size={6}>
                    <CodeOutlined />
                    <span>JSON-редактор и импорт</span>
                  </Space>
                ),
                children: (
                  <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
                    <Collapse
                      size="small"
                      items={[
                        {
                          key: 'import',
                          label: (
                            <Space>
                              <ImportOutlined />
                              <span>Импорт из полного стороннего JSON-конфига Xray</span>
                            </Space>
                          ),
                          children: (
                            <Space orientation="vertical" size="small" style={{ width: '100%' }}>
                              <Typography.Text type="secondary">
                                Вставьте готовый JSON-конфиг целиком — чужая маршрутизация и DNS
                                удалятся, устаревший VLESS vnext автоматически сконвертируется в
                                плоский формат Xray 26.12+, а аутбаунды и балансер перенесутся сюда.
                              </Typography.Text>
                              <Input.TextArea
                                rows={5}
                                value={importRaw}
                                onChange={(e) => setImportRaw(e.target.value)}
                                placeholder='{ "remarks": "...", "outbounds": [...], "routing": {...} }'
                              />
                              <Button
                                icon={<ImportOutlined />}
                                loading={importing}
                                onClick={handleExtract}
                                disabled={!importRaw.trim()}
                              >
                                Извлечь и проверить в Xray
                              </Button>
                            </Space>
                          ),
                        },
                      ]}
                    />

                    <div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: 6,
                        }}
                      >
                        <Typography.Text strong>
                          JSON профиля (outbounds, observatory, burstObservatory, balancer)
                        </Typography.Text>
                        <Button
                          size="small"
                          onClick={() => {
                            try {
                              setBodyJson(pretty(JSON.parse(bodyJson)));
                              setError(undefined);
                            } catch {
                              setError('Исправьте синтаксис JSON.');
                            }
                          }}
                        >
                          Форматировать
                        </Button>
                      </div>
                      <JsonEditor
                        value={bodyJson}
                        onChange={(v) => {
                          setBodyJson(v);
                          setError(undefined);
                        }}
                        minHeight="320px"
                        maxHeight="52vh"
                        readOnly={saving}
                      />
                    </div>
                  </Space>
                ),
              },
            ]}
          />
        </Space>
      </Modal>

      <LazyMount when={obModalOpen}>
        <OutboundFormModal
          open={obModalOpen}
          outbound={obEditIndex !== null ? (outbounds[obEditIndex] ?? null) : null}
          existingTags={existingTags}
          onClose={() => {
            setObModalOpen(false);
            setObEditIndex(null);
          }}
          onConfirm={handleOutboundModalConfirm}
        />
      </LazyMount>
    </>
  );
}
