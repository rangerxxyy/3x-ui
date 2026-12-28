import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Divider,
  Modal,
  Popconfirm,
  Space,
  Switch,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import ExtraProfileDrawer from './ExtraProfileDrawer';
import type {
  AutoBalancerSpec,
  BaseInbound,
  ClientOverride,
  ExtraProfile,
  JsonClientSummary,
} from './types';

interface ClientConfigDrawerProps {
  open: boolean;
  client: JsonClientSummary | null;
  baseInbounds: BaseInbound[];
  autoBalancer: AutoBalancerSpec;
  extras: ExtraProfile[];
  saving: boolean;
  onClose: () => void;
  onSave: (subId: string, config: ClientOverride) => Promise<boolean>;
  onReset: (subId: string) => Promise<boolean>;
}

type OrderEntry = {
  key: string;
  type: 'auto' | 'base' | 'extra' | 'custom';
  remarks: string;
  protocol: string;
  enabled: boolean;
  globalDisabled?: boolean;
  extraId?: string;
  customProfile?: ExtraProfile;
};

const TYPE_META: Record<OrderEntry['type'], { color: string; label: string }> = {
  auto: { color: 'purple', label: 'Автовыбор' },
  base: { color: 'blue', label: '3x-UI' },
  extra: { color: 'cyan', label: 'Каталог' },
  custom: { color: 'orange', label: 'Персональный' },
};

function buildInitialEntries(
  client: JsonClientSummary,
  baseInbounds: BaseInbound[],
  autoBalancer: AutoBalancerSpec,
  extras: ExtraProfile[],
): OrderEntry[] {
  const pref = client.config;
  const disabledBase = new Set(pref?.disabledBase ?? []);
  const includeAuto = pref ? pref.includeAuto : autoBalancer.enabled;
  const enabledExtras = pref
    ? new Set(pref.enabledExtras)
    : new Set(extras.filter((e) => e.enabled && e.defaultForNew !== false).map((e) => e.id));
  const customOutbounds = pref?.customOutbounds ?? [];

  const all: OrderEntry[] = [];
  all.push({
    key: `auto:${autoBalancer.id || 'auto-eu'}`,
    type: 'auto',
    remarks: autoBalancer.remarks || '🇪🇺 Автовыбор ⚡',
    protocol: 'balancer',
    enabled: includeAuto && autoBalancer.enabled,
    globalDisabled: !autoBalancer.enabled,
  });

  for (const ib of baseInbounds) {
    all.push({
      key: `base:${ib.remark}`,
      type: 'base',
      remarks: ib.remark,
      protocol: ib.protocol,
      enabled: !disabledBase.has(ib.remark),
    });
  }

  for (const ex of extras) {
    const proto = ex.balancer
      ? 'balancer'
      : String((ex.outbounds?.[0]?.protocol as string | undefined) || 'custom');
    const entry: OrderEntry = {
      key: `extra:${ex.id}`,
      type: 'extra',
      extraId: ex.id,
      remarks: ex.remarks,
      protocol: proto,
      enabled: enabledExtras.has(ex.id) && ex.enabled,
      globalDisabled: !ex.enabled,
    };
    const pos = ex.position || 'bottom';
    if (pos === 'top') {
      all.splice(1, 0, entry);
    } else if (pos.startsWith('after:')) {
      const needle = pos.slice(6);
      const idx = all.findIndex((it) => it.remarks.includes(needle));
      if (idx >= 0) all.splice(idx + 1, 0, entry);
      else all.push(entry);
    } else {
      all.push(entry);
    }
  }

  for (const c of customOutbounds) {
    const proto = c.balancer
      ? 'balancer'
      : String((c.outbounds?.[0]?.protocol as string | undefined) || 'custom');
    all.push({
      key: `custom:${c.id}`,
      type: 'custom',
      extraId: c.id,
      remarks: c.remarks,
      protocol: proto,
      enabled: c.enabled,
      customProfile: c,
    });
  }

  const order = pref?.order ?? [];
  if (order.length > 0) {
    const byKey = new Map(all.map((e) => [e.key, e]));
    const sorted: OrderEntry[] = [];
    const seen = new Set<string>();
    for (const k of order) {
      const hit = byKey.get(k);
      if (hit && !seen.has(k)) {
        sorted.push(hit);
        seen.add(k);
      }
    }
    for (const e of all) {
      if (!seen.has(e.key)) sorted.push(e);
    }
    return sorted;
  }
  return all;
}

export default function ClientConfigDrawer({
  open,
  client,
  baseInbounds,
  autoBalancer,
  extras,
  saving,
  onClose,
  onSave,
  onReset,
}: ClientConfigDrawerProps) {
  const [entries, setEntries] = useState<OrderEntry[]>([]);
  const [customEditorOpen, setCustomEditorOpen] = useState(false);
  const [editingCustom, setEditingCustom] = useState<ExtraProfile | null>(null);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!open || !client) return;
    setError(undefined);
    setEntries(buildInitialEntries(client, baseInbounds, autoBalancer, extras));
  }, [open, client, baseInbounds, autoBalancer, extras]);

  function toggleEntry(key: string, checked: boolean) {
    setError(undefined);
    setEntries((prev) =>
      prev.map((e) =>
        e.key === key
          ? {
              ...e,
              enabled: checked,
              customProfile: e.customProfile ? { ...e.customProfile, enabled: checked } : undefined,
            }
          : e,
      ),
    );
  }

  function moveEntry(idx: number, delta: -1 | 1) {
    setEntries((prev) => {
      const nextIdx = idx + delta;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  }

  function handleSaveCustomLocal(profile: ExtraProfile, originalId?: string): boolean {
    const proto = profile.balancer
      ? 'balancer'
      : String((profile.outbounds?.[0]?.protocol as string | undefined) || 'custom');
    const newKey = `custom:${profile.id}`;
    setEntries((prev) => {
      if (originalId) {
        return prev.map((e) =>
          e.key === `custom:${originalId}`
            ? {
                ...e,
                key: newKey,
                extraId: profile.id,
                remarks: profile.remarks,
                protocol: proto,
                enabled: profile.enabled,
                customProfile: profile,
              }
            : e,
        );
      }
      if (prev.some((e) => e.key === newKey)) {
        setError('Персональный аутбаунд с таким ID уже существует у этого клиента.');
        return prev;
      }
      return [
        ...prev,
        {
          key: newKey,
          type: 'custom',
          extraId: profile.id,
          remarks: profile.remarks,
          protocol: proto,
          enabled: profile.enabled,
          customProfile: profile,
        },
      ];
    });
    return true;
  }

  function deleteCustomLocal(key: string) {
    setEntries((prev) => prev.filter((e) => e.key !== key));
  }

  async function handleSaveClient() {
    if (!client) return;
    const enabledCount = entries.filter((e) => e.enabled && !e.globalDisabled).length;
    if (enabledCount === 0) {
      setError('Оставьте включённым хотя бы одно подключение для клиента.');
      return;
    }
    const disabledBase = entries
      .filter((e) => e.type === 'base' && !e.enabled)
      .map((e) => e.remarks);
    const autoEntry = entries.find((e) => e.type === 'auto');
    const enabledExtras = entries
      .filter((e) => e.type === 'extra' && e.enabled && e.extraId)
      .map((e) => e.extraId!);
    const customOutbounds = entries
      .filter((e) => e.type === 'custom' && e.customProfile)
      .map((e) => ({ ...e.customProfile!, enabled: e.enabled }));
    const order = entries.map((e) => e.key);

    const ok = await onSave(client.subId, {
      disabledBase,
      includeAuto: Boolean(autoEntry?.enabled),
      enabledExtras,
      order,
      customOutbounds,
    });
    if (ok) onClose();
  }

  const activeCount = entries.filter((e) => e.enabled && !e.globalDisabled).length;

  return (
    <>
      <Modal
        title={
          client ? (
            <Space>
              <span>JSON-аутбаунды клиента: {client.email}</span>
              <Tag color="green">{activeCount} активных</Tag>
            </Space>
          ) : (
            'Настройка JSON-аутбаундов'
          )
        }
        open={open}
        onCancel={onClose}
        width={780}
        destroyOnHidden
        footer={
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            {client?.customized ? (
              <Popconfirm
                title="Сбросить персональные настройки и вернуть общие?"
                onConfirm={async () => {
                  if (!client) return;
                  const ok = await onReset(client.subId);
                  if (ok) onClose();
                }}
                okText="Сбросить"
                cancelText="Отмена"
              >
                <Button icon={<UndoOutlined />} disabled={saving}>
                  Сбросить на общие
                </Button>
              </Popconfirm>
            ) : (
              <span />
            )}
            <Space>
              <Button onClick={onClose} disabled={saving}>
                Отмена
              </Button>
              <Button type="primary" loading={saving} onClick={handleSaveClient}>
                Сохранить клиента
              </Button>
            </Space>
          </div>
        }
      >
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          {error && <Alert showIcon type="error" title={error} />}

          <Typography.Text type="secondary">
            Управляйте набором и порядком подключений в JSON-подписке этого клиента. Изменения
            применяются сразу при обновлении подписки, Base64 не затрагивается.
          </Typography.Text>

          <div className="jsub-order-list">
            {entries.map((entry, idx) => {
              const meta = TYPE_META[entry.type];
              return (
                <div
                  key={entry.key}
                  className={`jsub-order-row ${!entry.enabled || entry.globalDisabled ? 'is-disabled' : ''}`}
                >
                  <div className="jsub-order-row-left">
                    <Switch
                      size="small"
                      checked={entry.enabled && !entry.globalDisabled}
                      disabled={entry.globalDisabled}
                      onChange={(checked) => toggleEntry(entry.key, checked)}
                    />
                    <Tag color={meta.color}>{meta.label}</Tag>
                    <Tooltip title={entry.remarks}>
                      <span className="jsub-order-row-title">{entry.remarks}</span>
                    </Tooltip>
                    <Tag>{entry.protocol}</Tag>
                    {entry.globalDisabled && <Tag color="default">выкл. глобально</Tag>}
                  </div>
                  <div className="jsub-order-row-actions">
                    {entry.type === 'custom' && entry.customProfile && (
                      <>
                        <Tooltip title="Редактировать (Форма 3x-UI / JSON)">
                          <Button
                            size="small"
                            icon={<EditOutlined />}
                            onClick={() => {
                              setEditingCustom(entry.customProfile!);
                              setCustomEditorOpen(true);
                            }}
                          />
                        </Tooltip>
                        <Popconfirm
                          title="Удалить персональный аутбаунд?"
                          onConfirm={() => deleteCustomLocal(entry.key)}
                          okText="Удалить"
                          cancelText="Отмена"
                        >
                          <Button size="small" danger icon={<DeleteOutlined />} />
                        </Popconfirm>
                      </>
                    )}
                    <Tooltip title="Выше">
                      <Button
                        size="small"
                        icon={<ArrowUpOutlined />}
                        disabled={idx === 0}
                        onClick={() => moveEntry(idx, -1)}
                      />
                    </Tooltip>
                    <Tooltip title="Ниже">
                      <Button
                        size="small"
                        icon={<ArrowDownOutlined />}
                        disabled={idx === entries.length - 1}
                        onClick={() => moveEntry(idx, 1)}
                      />
                    </Tooltip>
                  </div>
                </div>
              );
            })}
          </div>

          <Divider style={{ margin: '6px 0' }} />

          <div className="jsub-toolbar" style={{ marginBottom: 0 }}>
            <div>
              <Typography.Text strong>Персональные аутбаунды</Typography.Text>
              <div>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  Видны только этому клиенту, с автоматическим применением общего шаблона
                  маршрутизации.
                </Typography.Text>
              </div>
            </div>
            <Button
              type="dashed"
              icon={<PlusOutlined />}
              onClick={() => {
                setEditingCustom(null);
                setCustomEditorOpen(true);
              }}
            >
              Добавить персональный
            </Button>
          </div>
        </Space>
      </Modal>

      <ExtraProfileDrawer
        open={customEditorOpen}
        mode="custom"
        initial={editingCustom}
        baseInbounds={baseInbounds}
        saving={false}
        onClose={() => setCustomEditorOpen(false)}
        onSave={handleSaveCustomLocal}
      />
    </>
  );
}
