import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Col,
  DatePicker,
  Divider,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Spin,
  Switch,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import {
  ApiOutlined,
  ArrowDownOutlined,
  ArrowUpOutlined,
  CheckCircleOutlined,
  CodeOutlined,
  DeleteOutlined,
  EditOutlined,
  ImportOutlined,
  PlusOutlined,
  ReloadOutlined,
  SettingOutlined,
  UndoOutlined,
  UserOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import type { ClientRecord, InboundOption } from '@/hooks/useClients';
import { JsonEditor } from '@/components/form';
import { HttpUtil, RandomUtil } from '@/utils';
import SingleOutboundModal from './SingleOutboundModal';
import ExtraProfileDrawer from './ExtraProfileDrawer';
import type {
  AutoBalancerSpec,
  BaseInbound,
  ClientOverride,
  ClientPreviewData,
  ExtraProfile,
  JsonClientSummary,
} from './types';

export interface UnifiedClientSavePayload {
  mode: 'create' | 'edit';
  originalEmail?: string;
  subId: string;
  xuiClientPayload: Record<string, unknown>;
  inboundIds: number[];
  originalInboundIds: number[];
  jsonConfig: ClientOverride;
}

interface JsonClientModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialTab?: 'basic' | 'outbounds' | 'raw';
  jsonClient: JsonClientSummary | null;
  xuiClient: ClientRecord | null;
  attachedInboundIds: number[];
  xuiInbounds: InboundOption[];
  baseInbounds: BaseInbound[];
  autoBalancer: AutoBalancerSpec;
  extras: ExtraProfile[];
  groups: string[];
  saving: boolean;
  onClose: () => void;
  onSave: (payload: UnifiedClientSavePayload) => Promise<boolean>;
  onResetJson?: (subId: string) => Promise<boolean>;
  onResetTraffic?: (client: ClientRecord) => Promise<void>;
  onOpenAdvancedXui?: (email: string) => void;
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

const FLOW_OPTIONS = [
  { value: 'xtls-rprx-vision', label: 'xtls-rprx-vision' },
  { value: 'xtls-rprx-vision-udp443', label: 'xtls-rprx-vision-udp443' },
  { value: '', label: 'Без flow' },
];

const RESET_OPTIONS = [
  { value: 'never', label: 'Никогда' },
  { value: 'daily', label: 'Ежедневно' },
  { value: 'weekly', label: 'Еженедельно' },
  { value: 'monthly', label: 'Ежемесячно' },
];

const MULTI_CLIENT_PROTOCOLS = new Set([
  'shadowsocks',
  'vless',
  'vmess',
  'trojan',
  'hysteria',
  'wireguard',
  'mtproto',
  'amneziawg',
  'tuic',
  'masque',
]);

const pretty = (v: unknown) => JSON.stringify(v, null, 2);

function bytesToGB(bytes?: number): number {
  if (!bytes || bytes <= 0) return 0;
  return Math.round((bytes / (1024 * 1024 * 1024)) * 100) / 100;
}

function gbToBytes(gb: number): number {
  if (!gb || gb <= 0) return 0;
  return Math.round(gb * 1024 * 1024 * 1024);
}

function buildInitialEntries(
  pref: ClientOverride | null,
  baseInbounds: BaseInbound[],
  autoBalancer: AutoBalancerSpec,
  extras: ExtraProfile[],
): OrderEntry[] {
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

export default function JsonClientModal({
  open,
  mode,
  initialTab = 'basic',
  jsonClient,
  xuiClient,
  attachedInboundIds,
  xuiInbounds,
  baseInbounds,
  autoBalancer,
  extras,
  groups,
  saving,
  onClose,
  onSave,
  onResetJson,
  onResetTraffic,
  onOpenAdvancedXui,
}: JsonClientModalProps) {
  const [tab, setTab] = useState<'basic' | 'outbounds' | 'raw'>(initialTab);
  const [error, setError] = useState<string>();

  // --- Basic / 3x-UI Client fields ---
  const [email, setEmail] = useState('');
  const [enable, setEnable] = useState(true);
  const [totalGB, setTotalGB] = useState(0);
  const [limitIp, setLimitIp] = useState(0);
  const [limitHwid, setLimitHwid] = useState(0);
  const [expiryMs, setExpiryMs] = useState(0);
  const [trafficReset, setTrafficReset] = useState('never');
  const [comment, setComment] = useState('');
  const [group, setGroup] = useState('');
  const [tgId, setTgId] = useState(0);
  const [inboundIds, setInboundIds] = useState<number[]>([]);
  const [uuid, setUuid] = useState('');
  const [subId, setSubId] = useState('');
  const [password, setPassword] = useState('');
  const [auth, setAuth] = useState('');
  const [flow, setFlow] = useState('xtls-rprx-vision');

  // --- JSON Subscription per-client fields ---
  const [entries, setEntries] = useState<OrderEntry[]>([]);
  const [itemDescriptions, setItemDescriptions] = useState<Record<string, string>>({});
  const [itemOverrides, setItemOverrides] = useState<Record<string, Record<string, unknown>>>({});

  // --- Nested personal outbound modals ---
  const [singleModalOpen, setSingleModalOpen] = useState(false);
  const [editingSingle, setEditingSingle] = useState<ExtraProfile | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<ExtraProfile | null>(null);

  // --- Raw JSON editor tab ---
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<ClientPreviewData | null>(null);
  const [selectedRawKey, setSelectedRawKey] = useState<string>('__all__');
  const [rawEditorText, setRawEditorText] = useState('');
  const [rawDirty, setRawDirty] = useState(false);
  const [rawNotice, setRawNotice] = useState<{ type: 'success' | 'error'; text: string }>();
  const [testingRaw, setTestingRaw] = useState(false);

  const selectableInbounds = useMemo(
    () =>
      xuiInbounds
        .filter((ib) => MULTI_CLIENT_PROTOCOLS.has(ib.protocol || ''))
        .filter((ib) => ib.enable || attachedInboundIds.includes(ib.id)),
    [xuiInbounds, attachedInboundIds],
  );

  useEffect(() => {
    if (!open) return;
    setError(undefined);
    setRawNotice(undefined);
    setPreviewData(null);
    setSelectedRawKey('__all__');
    setRawEditorText('');
    setTab(initialTab);

    if (mode === 'edit' && jsonClient) {
      setEmail(xuiClient?.email || jsonClient.email);
      setEnable(xuiClient ? xuiClient.enable !== false : jsonClient.enable);
      setTotalGB(bytesToGB(xuiClient?.totalGB));
      setLimitIp(Number(xuiClient?.limitIp ?? 0));
      setLimitHwid(Number(xuiClient?.limitHwid ?? jsonClient.limitHwid ?? 0));
      setExpiryMs(Number(xuiClient?.expiryTime ?? 0));
      setTrafficReset(String(xuiClient?.trafficReset || 'never'));
      setComment(String(xuiClient?.comment ?? jsonClient.comment ?? ''));
      setGroup(String(xuiClient?.group ?? jsonClient.groupName ?? ''));
      setTgId(Number(xuiClient?.tgId ?? 0));
      setInboundIds(
        attachedInboundIds.length > 0
          ? [...attachedInboundIds]
          : selectableInbounds.filter((ib) => ib.enable).map((ib) => ib.id),
      );
      setUuid(String(xuiClient?.id || xuiClient?.uuid || RandomUtil.randomUUID()));
      setSubId(String(xuiClient?.subId || jsonClient.subId));
      setPassword(String(xuiClient?.password || RandomUtil.randomLowerAndNum(16)));
      setAuth(String(xuiClient?.auth || RandomUtil.randomSeq(16)));
      setFlow(String(xuiClient?.flow ?? 'xtls-rprx-vision'));

      const pref = jsonClient.config;
      setEntries(buildInitialEntries(pref, baseInbounds, autoBalancer, extras));
      setItemDescriptions({ ...(pref?.itemDescriptions ?? {}) });
      setItemOverrides(structuredClone(pref?.itemOverrides ?? {}));
    } else {
      setEmail('');
      setEnable(true);
      setTotalGB(0);
      setLimitIp(0);
      setLimitHwid(0);
      setExpiryMs(0);
      setTrafficReset('never');
      setComment('');
      setGroup('');
      setTgId(0);
      setInboundIds(selectableInbounds.filter((ib) => ib.enable).map((ib) => ib.id));
      setUuid(RandomUtil.randomUUID());
      setSubId(RandomUtil.randomLowerAndNum(16));
      setPassword(RandomUtil.randomLowerAndNum(16));
      setAuth(RandomUtil.randomSeq(16));
      setFlow('xtls-rprx-vision');

      setEntries(buildInitialEntries(null, baseInbounds, autoBalancer, extras));
      setItemDescriptions({});
      setItemOverrides({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, jsonClient, xuiClient, initialTab]);

  async function loadClientPreview(targetKey?: string) {
    if (mode !== 'edit' || !jsonClient?.subId) return;
    setPreviewLoading(true);
    setRawNotice(undefined);
    const res = await HttpUtil.post<ClientPreviewData>(
      '/panel/json-routing/profile',
      { action: 'preview_client', subId: jsonClient.subId },
      { headers: { 'Content-Type': 'application/json' }, silent: true, timeout: 30000 },
    );
    setPreviewLoading(false);
    if (!res.success || !res.obj) {
      setRawNotice({ type: 'error', text: res.msg || 'Не удалось загрузить JSON клиента.' });
      return;
    }
    setPreviewData(res.obj);
    const pick = targetKey ?? selectedRawKey;
    if (pick !== '__all__') {
      const override = itemOverrides[pick];
      const hit = res.obj.items?.find((it) => it.key === pick);
      if (override) {
        setSelectedRawKey(pick);
        setRawEditorText(pretty(override));
      } else if (hit) {
        setSelectedRawKey(pick);
        setRawEditorText(pretty(hit.config));
      } else {
        setSelectedRawKey('__all__');
        setRawEditorText(res.obj.json);
      }
    } else {
      setRawEditorText(res.obj.json);
    }
  }

  function buildCurrentJsonConfig(): ClientOverride {
    const autoEntry = entries.find((e) => e.type === 'auto');
    const disabledBase = entries
      .filter((e) => e.type === 'base' && !e.enabled)
      .map((e) => e.remarks);
    const enabledExtras = entries
      .filter((e) => e.type === 'extra' && e.enabled && e.extraId)
      .map((e) => e.extraId!);
    const customOutbounds = entries
      .filter((e) => e.type === 'custom' && e.customProfile)
      .map((e) => ({ ...e.customProfile!, enabled: e.enabled }));
    const cleanDescs: Record<string, string> = {};
    for (const [k, v] of Object.entries(itemDescriptions)) {
      const trimmed = v.trim();
      if (trimmed) cleanDescs[k] = trimmed;
    }
    return {
      disabledBase,
      includeAuto: Boolean(autoEntry?.enabled),
      enabledExtras,
      order: entries.map((e) => e.key),
      customOutbounds,
      itemDescriptions: cleanDescs,
      itemOverrides,
    };
  }

  function handleTabChange(next: string) {
    const target = next as 'basic' | 'outbounds' | 'raw';
    setTab(target);
    if (target === 'raw') {
      if (mode === 'edit') {
        if (!previewData) void loadClientPreview();
      } else {
        setRawEditorText(pretty(buildCurrentJsonConfig()));
      }
    }
  }

  function jumpToItemRawJson(key: string) {
    setTab('raw');
    setRawNotice(undefined);
    if (mode === 'edit') {
      setSelectedRawKey(key);
      if (itemOverrides[key]) {
        setRawEditorText(pretty(itemOverrides[key]));
        if (!previewData) void loadClientPreview(key);
      } else if (previewData) {
        const hit = previewData.items?.find((it) => it.key === key);
        setRawEditorText(hit ? pretty(hit.config) : previewData.json);
      } else {
        void loadClientPreview(key);
      }
    } else {
      setRawEditorText(pretty(buildCurrentJsonConfig()));
    }
  }

  function handleSelectRawKey(key: string) {
    setSelectedRawKey(key);
    setRawDirty(false);
    setRawNotice(undefined);
    if (key === '__all__') {
      setRawEditorText(previewData?.json || '[]');
      return;
    }
    if (itemOverrides[key]) {
      setRawEditorText(pretty(itemOverrides[key]));
      return;
    }
    const hit = previewData?.items?.find((it) => it.key === key);
    setRawEditorText(hit ? pretty(hit.config) : '{}');
  }

  async function handleTestRawJson() {
    setRawNotice(undefined);
    try {
      const parsed = JSON.parse(rawEditorText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setRawNotice({
          type: 'error',
          text: 'Выберите конкретный конфиг (JSON-объект) для проверки в Xray.',
        });
        return;
      }
      setTestingRaw(true);
      const res = await HttpUtil.post(
        '/panel/json-routing/profile',
        { action: 'test_config', config: parsed },
        { headers: { 'Content-Type': 'application/json' }, silent: true, timeout: 25000 },
      );
      setTestingRaw(false);
      setRawNotice({
        type: res.success ? 'success' : 'error',
        text: res.msg || (res.success ? 'Проверка Xray пройдена.' : 'Xray отклонил конфиг.'),
      });
    } catch {
      setRawNotice({ type: 'error', text: 'Синтаксическая ошибка JSON.' });
    }
  }

  function handleApplyRawOverride() {
    setRawNotice(undefined);
    if (mode === 'create') {
      try {
        const parsed = JSON.parse(rawEditorText) as ClientOverride;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          setRawNotice({ type: 'error', text: 'Ожидается JSON-объект настроек клиента.' });
          return;
        }
        setEntries(buildInitialEntries(parsed, baseInbounds, autoBalancer, extras));
        setItemDescriptions({ ...(parsed.itemDescriptions ?? {}) });
        setItemOverrides(structuredClone(parsed.itemOverrides ?? {}));
        setRawNotice({ type: 'success', text: 'JSON применён к настройкам нового клиента.' });
      } catch {
        setRawNotice({ type: 'error', text: 'Синтаксическая ошибка JSON.' });
      }
      return;
    }
    if (selectedRawKey === '__all__') return;
    try {
      const parsed = JSON.parse(rawEditorText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setRawNotice({ type: 'error', text: 'Ожидается JSON-объект одного конфига Xray.' });
        return;
      }
      setItemOverrides((prev) => ({
        ...prev,
        [selectedRawKey]: parsed as Record<string, unknown>,
      }));
      setRawDirty(false);
      setRawNotice({
        type: 'success',
        text: 'Ручной JSON подготовлен для этого конфига. Нажмите «Сохранить клиента», чтобы применить.',
      });
    } catch {
      setRawNotice({ type: 'error', text: 'Синтаксическая ошибка JSON.' });
    }
  }

  function handleClearRawOverride(key: string) {
    setItemOverrides((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
    const hit = previewData?.items?.find((it) => it.key === key);
    if (hit) setRawEditorText(pretty(hit.config));
    setRawNotice({
      type: 'success',
      text: 'Ручной JSON сброшен — конфиг снова будет собираться автоматически. Нажмите «Сохранить клиента».',
    });
  }

  // --- Entry list helpers ---
  function toggleEntry(key: string, checked: boolean) {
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

  function moveEntryTo(fromIdx: number, toIdx: number) {
    setEntries((prev) => {
      const clamped = Math.max(0, Math.min(prev.length - 1, toIdx));
      if (clamped === fromIdx) return prev;
      const copy = [...prev];
      const [item] = copy.splice(fromIdx, 1);
      copy.splice(clamped, 0, item);
      return copy;
    });
  }

  function savePersonalLocal(profile: ExtraProfile, originalId?: string): boolean {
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

  function deletePersonalLocal(key: string) {
    setEntries((prev) => prev.filter((e) => e.key !== key));
    setItemDescriptions((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setItemOverrides((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function openEditPersonal(profile: ExtraProfile) {
    const nonSys = profile.outbounds.filter(
      (o) => o.protocol !== 'freedom' && o.protocol !== 'blackhole',
    );
    if (profile.balancer || nonSys.length > 1) {
      setEditingProfile(profile);
      setProfileModalOpen(true);
    } else {
      setEditingSingle(profile);
      setSingleModalOpen(true);
    }
  }

  async function handleSubmitAll() {
    setError(undefined);
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setTab('basic');
      setError('Укажите Email (имя) клиента.');
      return;
    }
    const cleanSubId = subId.trim() || RandomUtil.randomLowerAndNum(16);
    const activeEntries = entries.filter((e) => e.enabled && !e.globalDisabled);
    if (activeEntries.length === 0) {
      setTab('outbounds');
      setError('Оставьте хотя бы один активный JSON-аутбаунд.');
      return;
    }

    // Auto-apply unsaved raw JSON edits on Tab 3 so users never lose changes on Save
    let finalOverrides = itemOverrides;
    if (mode === 'edit' && tab === 'raw' && selectedRawKey !== '__all__' && rawDirty) {
      try {
        const parsed = JSON.parse(rawEditorText);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          setError('В редакторе «Сырой JSON клиента» ожидается JSON-объект одного конфига.');
          return;
        }
        finalOverrides = {
          ...itemOverrides,
          [selectedRawKey]: parsed as Record<string, unknown>,
        };
        setItemOverrides(finalOverrides);
        setRawDirty(false);
      } catch {
        setError('Исправьте синтаксическую ошибку в «Сырой JSON клиента» перед сохранением.');
        return;
      }
    }

    const jsonConfig: ClientOverride = {
      ...buildCurrentJsonConfig(),
      itemOverrides: finalOverrides,
    };

    const originalBytes = mode === 'edit' ? xuiClient?.totalGB : undefined;
    const totalBytes =
      originalBytes != null && totalGB === bytesToGB(originalBytes)
        ? originalBytes
        : gbToBytes(totalGB);

    const xuiClientPayload: Record<string, unknown> = {
      email: cleanEmail,
      subId: cleanSubId,
      id: uuid.trim() || RandomUtil.randomUUID(),
      uuid: uuid.trim() || RandomUtil.randomUUID(),
      password: password.trim() || RandomUtil.randomLowerAndNum(16),
      auth: auth.trim() || RandomUtil.randomSeq(16),
      flow: flow || '',
      security: xuiClient?.security || 'auto',
      clientHostRuleIds: xuiClient?.clientHostRuleIds ?? [],
      totalGB: totalBytes,
      expiryTime: expiryMs || 0,
      reset: Number(xuiClient?.reset ?? 0),
      resetDay: Number(xuiClient?.resetDay ?? 0),
      resetWeekday: Number(xuiClient?.resetWeekday ?? 0),
      resetMax: Number(xuiClient?.resetMax ?? 0),
      trafficReset: trafficReset || 'never',
      trafficResetDay: Number(xuiClient?.trafficResetDay ?? 1),
      limitIp: Number(limitIp) || 0,
      limitHwid: Number(limitHwid) || 0,
      tgId: Number(tgId) || 0,
      group: group.trim(),
      comment: comment.trim(),
      enable,
    };

    const ok = await onSave({
      mode,
      originalEmail: mode === 'edit' ? xuiClient?.email || jsonClient?.email : undefined,
      subId: cleanSubId,
      xuiClientPayload,
      inboundIds,
      originalInboundIds: attachedInboundIds,
      jsonConfig,
    });
    if (ok) onClose();
  }

  const activeCount = entries.filter((e) => e.enabled && !e.globalDisabled).length;
  const overridesCount = Object.keys(itemOverrides).length;

  return (
    <>
      <Modal
        open={open}
        title={
          <Space wrap>
            <UserOutlined />
            <span>
              {mode === 'create'
                ? 'Создать JSON-клиента'
                : `Редактор JSON-клиента: ${jsonClient?.email ?? email}`}
            </span>
            <Tag color="green">{activeCount} активных</Tag>
            {overridesCount > 0 && <Tag color="gold">{overridesCount} ручных JSON</Tag>}
          </Space>
        }
        width={980}
        onCancel={onClose}
        destroyOnHidden
        styles={{ body: { maxHeight: '76vh', overflowY: 'auto', paddingTop: 10 } }}
        footer={
          <div className="jsub-toolbar" style={{ marginBottom: 0 }}>
            <Space wrap>
              {mode === 'edit' && jsonClient?.customized && onResetJson && (
                <Popconfirm
                  title="Сбросить JSON-настройки клиента на общие по умолчанию?"
                  okText="Сбросить"
                  cancelText="Отмена"
                  onConfirm={async () => {
                    const ok = await onResetJson(jsonClient.subId);
                    if (ok) onClose();
                  }}
                >
                  <Button icon={<UndoOutlined />} disabled={saving}>
                    Сбросить JSON на общие
                  </Button>
                </Popconfirm>
              )}
              {mode === 'edit' && xuiClient && onResetTraffic && (
                <Popconfirm
                  title={`Сбросить трафик клиента «${xuiClient.email}»?`}
                  okText="Сбросить"
                  cancelText="Отмена"
                  onConfirm={() => void onResetTraffic(xuiClient)}
                >
                  <Button danger disabled={saving}>
                    Сбросить трафик
                  </Button>
                </Popconfirm>
              )}
              {mode === 'edit' && jsonClient && onOpenAdvancedXui && (
                <Button
                  icon={<SettingOutlined />}
                  onClick={() => {
                    onClose();
                    onOpenAdvancedXui(jsonClient.email);
                  }}
                >
                  IP / HWID / История
                </Button>
              )}
            </Space>
            <Space>
              <Button onClick={onClose}>Отмена</Button>
              <Button type="primary" loading={saving} onClick={() => void handleSubmitAll()}>
                {mode === 'create' ? 'Создать клиента и JSON' : 'Сохранить клиента и JSON'}
              </Button>
            </Space>
          </div>
        }
      >
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          {error && <Alert type="error" showIcon title={error} />}

          <Tabs
            activeKey={tab}
            onChange={handleTabChange}
            items={[
              {
                key: 'basic',
                label: (
                  <Space size={6}>
                    <UserOutlined />
                    <span>Основные и лимиты</span>
                  </Space>
                ),
                children: (
                  <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
                    <Row gutter={[12, 12]} align="middle">
                      <Col xs={24} md={10}>
                        <Typography.Text strong>Email / Имя клиента *</Typography.Text>
                        <Space.Compact style={{ width: '100%', marginTop: 4 }}>
                          <Input
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="например MyPhone-2"
                          />
                          {mode === 'create' && (
                            <Tooltip title="Случайное имя">
                              <Button
                                icon={<ReloadOutlined />}
                                onClick={() => setEmail(RandomUtil.randomLowerAndNum(8))}
                              />
                            </Tooltip>
                          )}
                        </Space.Compact>
                      </Col>
                      <Col xs={12} md={6}>
                        <Typography.Text strong>Лимит трафика (ГБ)</Typography.Text>
                        <InputNumber
                          style={{ width: '100%', marginTop: 4 }}
                          min={0}
                          step={10}
                          value={totalGB}
                          onChange={(v) => setTotalGB(Number(v || 0))}
                        />
                      </Col>
                      <Col xs={12} md={4}>
                        <Typography.Text strong>Лимит IP</Typography.Text>
                        <InputNumber
                          style={{ width: '100%', marginTop: 4 }}
                          min={0}
                          value={limitIp}
                          onChange={(v) => setLimitIp(Number(v || 0))}
                        />
                      </Col>
                      <Col xs={12} md={4}>
                        <Typography.Text strong>Лимит HWID</Typography.Text>
                        <InputNumber
                          style={{ width: '100%', marginTop: 4 }}
                          min={0}
                          value={limitHwid}
                          onChange={(v) => setLimitHwid(Number(v || 0))}
                        />
                      </Col>
                    </Row>

                    <Row gutter={[12, 12]} align="middle">
                      <Col xs={24} md={8}>
                        <Typography.Text strong>Срок действия</Typography.Text>
                        <DatePicker
                          showTime
                          style={{ width: '100%', marginTop: 4 }}
                          placeholder="Бессрочно (∞)"
                          value={expiryMs > 0 ? dayjs(expiryMs) : null}
                          onChange={(d) => setExpiryMs(d ? d.valueOf() : 0)}
                        />
                      </Col>
                      <Col xs={12} md={6}>
                        <Typography.Text strong>Сброс трафика</Typography.Text>
                        <Select
                          style={{ width: '100%', marginTop: 4 }}
                          value={trafficReset}
                          options={RESET_OPTIONS}
                          onChange={setTrafficReset}
                        />
                      </Col>
                      <Col xs={12} md={6}>
                        <Typography.Text strong>Группа</Typography.Text>
                        <Select
                          mode="tags"
                          maxCount={1}
                          allowClear
                          style={{ width: '100%', marginTop: 4 }}
                          placeholder="без группы"
                          value={group ? [group] : []}
                          options={groups.map((g) => ({ value: g, label: g }))}
                          onChange={(v) => setGroup(v[0] || '')}
                        />
                      </Col>
                      <Col xs={24} md={4} style={{ paddingTop: 22 }}>
                        <Space>
                          <Switch checked={enable} onChange={setEnable} />
                          <span>Включён</span>
                        </Space>
                      </Col>
                    </Row>

                    <Row gutter={[12, 12]}>
                      <Col xs={24} md={16}>
                        <Typography.Text strong>Комментарий</Typography.Text>
                        <Input
                          style={{ marginTop: 4 }}
                          value={comment}
                          onChange={(e) => setComment(e.target.value)}
                          placeholder="Заметка по клиенту"
                        />
                      </Col>
                      <Col xs={24} md={8}>
                        <Typography.Text strong>ID пользователя Telegram</Typography.Text>
                        <InputNumber
                          style={{ width: '100%', marginTop: 4 }}
                          min={0}
                          value={tgId}
                          onChange={(v) => setTgId(Number(v || 0))}
                        />
                      </Col>
                    </Row>

                    <div>
                      <Typography.Text strong>
                        Привязка к входящим 3x-UI (базовые серверы для этого клиента)
                      </Typography.Text>
                      <Select
                        mode="multiple"
                        style={{ width: '100%', marginTop: 4 }}
                        value={inboundIds}
                        onChange={setInboundIds}
                        placeholder="Выберите входящие 3x-UI"
                        options={selectableInbounds.map((ib) => ({
                          value: ib.id,
                          label: `${ib.remark || ib.tag} (${ib.protocol})`,
                        }))}
                      />
                    </div>

                    <Divider style={{ margin: '4px 0' }}>Учётные данные</Divider>

                    <Row gutter={[12, 12]}>
                      <Col xs={24} md={12}>
                        <Typography.Text strong>UUID</Typography.Text>
                        <Space.Compact style={{ width: '100%', marginTop: 4 }}>
                          <Input value={uuid} onChange={(e) => setUuid(e.target.value)} />
                          <Button
                            icon={<ReloadOutlined />}
                            onClick={() => setUuid(RandomUtil.randomUUID())}
                          />
                        </Space.Compact>
                      </Col>
                      <Col xs={24} md={12}>
                        <Typography.Text strong>ID подписки (subId)</Typography.Text>
                        <Space.Compact style={{ width: '100%', marginTop: 4 }}>
                          <Input
                            value={subId}
                            disabled={mode === 'edit'}
                            onChange={(e) => setSubId(e.target.value)}
                          />
                          {mode === 'create' && (
                            <Button
                              icon={<ReloadOutlined />}
                              onClick={() => setSubId(RandomUtil.randomLowerAndNum(16))}
                            />
                          )}
                        </Space.Compact>
                      </Col>
                      <Col xs={24} md={8}>
                        <Typography.Text strong>Пароль</Typography.Text>
                        <Space.Compact style={{ width: '100%', marginTop: 4 }}>
                          <Input value={password} onChange={(e) => setPassword(e.target.value)} />
                          <Button
                            icon={<ReloadOutlined />}
                            onClick={() => setPassword(RandomUtil.randomLowerAndNum(16))}
                          />
                        </Space.Compact>
                      </Col>
                      <Col xs={24} md={8}>
                        <Typography.Text strong>Авторизация Hysteria</Typography.Text>
                        <Space.Compact style={{ width: '100%', marginTop: 4 }}>
                          <Input value={auth} onChange={(e) => setAuth(e.target.value)} />
                          <Button
                            icon={<ReloadOutlined />}
                            onClick={() => setAuth(RandomUtil.randomSeq(16))}
                          />
                        </Space.Compact>
                      </Col>
                      <Col xs={24} md={8}>
                        <Typography.Text strong>Flow</Typography.Text>
                        <Select
                          style={{ width: '100%', marginTop: 4 }}
                          value={flow}
                          options={FLOW_OPTIONS}
                          onChange={setFlow}
                        />
                      </Col>
                    </Row>
                  </Space>
                ),
              },
              {
                key: 'outbounds',
                label: (
                  <Space size={6}>
                    <ApiOutlined />
                    <span>JSON-аутбаунды и порядок</span>
                    <Tag color="green" style={{ marginInlineEnd: 0 }}>
                      {activeCount}/{entries.length}
                    </Tag>
                  </Space>
                ),
                children: (
                  <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
                    <div className="jsub-toolbar" style={{ marginBottom: 0 }}>
                      <Space wrap size={8}>
                        <Button
                          size="small"
                          onClick={() =>
                            setEntries((prev) =>
                              prev.map((e) => (e.globalDisabled ? e : { ...e, enabled: true })),
                            )
                          }
                        >
                          Включить все
                        </Button>
                        <Button
                          size="small"
                          onClick={() =>
                            setEntries((prev) =>
                              prev.map((e) => ({
                                ...e,
                                enabled: e.type === 'base' || e.type === 'auto',
                              })),
                            )
                          }
                        >
                          Только базовые
                        </Button>
                      </Space>
                      <Space wrap size={8}>
                        <Button
                          type="primary"
                          size="small"
                          icon={<PlusOutlined />}
                          onClick={() => {
                            setEditingSingle(null);
                            setSingleModalOpen(true);
                          }}
                        >
                          Новый аутбаунд
                        </Button>
                        <Button
                          size="small"
                          icon={<ImportOutlined />}
                          onClick={() => {
                            setEditingProfile(null);
                            setProfileModalOpen(true);
                          }}
                        >
                          Импорт / Балансер
                        </Button>
                      </Space>
                    </div>

                    <div className="jsub-order-list">
                      {entries.map((entry, idx) => {
                        const meta = TYPE_META[entry.type];
                        const hasOverride = Boolean(itemOverrides[entry.key]);
                        return (
                          <div
                            key={entry.key}
                            className={`jsub-order-row ${entry.enabled ? '' : 'is-disabled'}`}
                          >
                            <Tooltip title="Позиция в списке (можно ввести цифру)">
                              <InputNumber
                                size="small"
                                min={1}
                                max={entries.length}
                                value={idx + 1}
                                style={{ width: 54, flexShrink: 0 }}
                                onChange={(val) => {
                                  if (typeof val === 'number' && !Number.isNaN(val)) {
                                    moveEntryTo(idx, val - 1);
                                  }
                                }}
                              />
                            </Tooltip>
                            <Switch
                              size="small"
                              checked={entry.enabled && !entry.globalDisabled}
                              disabled={entry.globalDisabled}
                              onChange={(checked) => toggleEntry(entry.key, checked)}
                            />
                            <div className="jsub-order-main">
                              <Tag color={meta.color} style={{ marginInlineEnd: 0 }}>
                                {meta.label}
                              </Tag>
                              <Typography.Text strong className="jsub-order-title">
                                {entry.remarks}
                              </Typography.Text>
                              <Tag style={{ marginInlineEnd: 0 }}>{entry.protocol}</Tag>
                              {hasOverride && (
                                <Tag color="gold" style={{ marginInlineEnd: 0 }}>
                                  Ручной JSON
                                </Tag>
                              )}
                              {entry.globalDisabled && (
                                <Tag color="default" style={{ marginInlineEnd: 0 }}>
                                  Выкл. глобально
                                </Tag>
                              )}
                            </div>

                            <Input
                              size="small"
                              style={{ width: 185 }}
                              maxLength={60}
                              placeholder="Подпись Happ (до 30)..."
                              value={itemDescriptions[entry.key] ?? ''}
                              onChange={(e) =>
                                setItemDescriptions((prev) => ({
                                  ...prev,
                                  [entry.key]: e.target.value,
                                }))
                              }
                            />

                            <div className="jsub-order-actions">
                              <Tooltip title="Редактировать JSON этого конфига">
                                <Button
                                  size="small"
                                  icon={<CodeOutlined />}
                                  type={hasOverride ? 'primary' : 'default'}
                                  ghost={hasOverride}
                                  onClick={() => jumpToItemRawJson(entry.key)}
                                />
                              </Tooltip>
                              {entry.type === 'custom' && entry.customProfile && (
                                <>
                                  <Tooltip title="Редактировать параметры аутбаунда">
                                    <Button
                                      size="small"
                                      icon={<EditOutlined />}
                                      onClick={() => openEditPersonal(entry.customProfile!)}
                                    />
                                  </Tooltip>
                                  <Popconfirm
                                    title={`Удалить персональный «${entry.remarks}»?`}
                                    okText="Удалить"
                                    cancelText="Отмена"
                                    onConfirm={() => deletePersonalLocal(entry.key)}
                                  >
                                    <Button size="small" danger icon={<DeleteOutlined />} />
                                  </Popconfirm>
                                </>
                              )}
                              <Button
                                size="small"
                                icon={<ArrowUpOutlined />}
                                disabled={idx === 0}
                                onClick={() => moveEntry(idx, -1)}
                              />
                              <Button
                                size="small"
                                icon={<ArrowDownOutlined />}
                                disabled={idx === entries.length - 1}
                                onClick={() => moveEntry(idx, 1)}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </Space>
                ),
              },
              {
                key: 'raw',
                label: (
                  <Space size={6}>
                    <CodeOutlined />
                    <span>Сырой JSON клиента</span>
                    {overridesCount > 0 && (
                      <Tag color="gold" style={{ marginInlineEnd: 0 }}>
                        {overridesCount}
                      </Tag>
                    )}
                  </Space>
                ),
                children: (
                  <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
                    {previewData?.syntheticBase && mode === 'edit' && (
                      <Alert
                        type="warning"
                        showIcon
                        title="У клиента включён лимит HWID — базовые 3x-UI конфиги показаны в упрощённом виде. Редактируйте вручную только доп. или персональные конфиги."
                      />
                    )}
                    {rawNotice && (
                      <Alert
                        type={rawNotice.type}
                        showIcon
                        closable
                        onClose={() => setRawNotice(undefined)}
                        title={rawNotice.text}
                      />
                    )}

                    {mode === 'edit' ? (
                      <>
                        <div className="jsub-toolbar" style={{ marginBottom: 0 }}>
                          <Select
                            style={{ minWidth: 320, flex: 1 }}
                            value={selectedRawKey}
                            onChange={handleSelectRawKey}
                            options={[
                              {
                                value: '__all__',
                                label: `Весь итоговый массив подписки (${previewData?.count ?? 0} конфигов — просмотр)`,
                              },
                              ...(previewData?.items ?? []).map((it) => ({
                                value: it.key,
                                label: `${it.remarks}${itemOverrides[it.key] ? ' [Ручной JSON]' : ''}`,
                              })),
                            ]}
                          />
                          <Space wrap>
                            <Button
                              icon={<ReloadOutlined />}
                              loading={previewLoading}
                              onClick={() => void loadClientPreview()}
                            >
                              Обновить
                            </Button>
                            {selectedRawKey !== '__all__' && (
                              <>
                                <Button
                                  icon={<CheckCircleOutlined />}
                                  loading={testingRaw}
                                  onClick={() => void handleTestRawJson()}
                                >
                                  Проверить в Xray
                                </Button>
                                <Button type="primary" onClick={handleApplyRawOverride}>
                                  Применить ручной JSON
                                </Button>
                                {itemOverrides[selectedRawKey] && (
                                  <Button
                                    danger
                                    icon={<UndoOutlined />}
                                    onClick={() => handleClearRawOverride(selectedRawKey)}
                                  >
                                    Сбросить ручной JSON
                                  </Button>
                                )}
                              </>
                            )}
                          </Space>
                        </div>

                        {previewLoading ? (
                          <div style={{ textAlign: 'center', padding: 48 }}>
                            <Spin />
                          </div>
                        ) : (
                          <JsonEditor
                            value={rawEditorText}
                            onChange={(v) => {
                              setRawEditorText(v);
                              setRawDirty(true);
                            }}
                            readOnly={selectedRawKey === '__all__'}
                            minHeight="360px"
                            maxHeight="54vh"
                          />
                        )}
                      </>
                    ) : (
                      <>
                        <div className="jsub-toolbar" style={{ marginBottom: 0 }}>
                          <Typography.Text type="secondary">
                            JSON-конфигурация подписки нового клиента (можно править вручную и
                            применить до создания).
                          </Typography.Text>
                          <Button type="primary" onClick={handleApplyRawOverride}>
                            Применить JSON в форму
                          </Button>
                        </div>
                        <JsonEditor
                          value={rawEditorText}
                          onChange={setRawEditorText}
                          minHeight="360px"
                          maxHeight="54vh"
                        />
                      </>
                    )}
                  </Space>
                ),
              },
            ]}
          />
        </Space>
      </Modal>

      <SingleOutboundModal
        open={singleModalOpen}
        mode="custom"
        initial={editingSingle}
        baseInbounds={baseInbounds}
        saving={false}
        onClose={() => {
          setSingleModalOpen(false);
          setEditingSingle(null);
        }}
        onSave={(profile, originalId) => savePersonalLocal(profile, originalId)}
      />

      <ExtraProfileDrawer
        open={profileModalOpen}
        mode="custom"
        initial={editingProfile}
        baseInbounds={baseInbounds}
        saving={false}
        onClose={() => {
          setProfileModalOpen(false);
          setEditingProfile(null);
        }}
        onSave={(profile, originalId) => savePersonalLocal(profile, originalId)}
      />
    </>
  );
}
