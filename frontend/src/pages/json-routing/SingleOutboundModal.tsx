import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Col,
  Divider,
  Input,
  InputNumber,
  Modal,
  Row,
  Segmented,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import {
  CheckCircleOutlined,
  CodeOutlined,
  FormOutlined,
  LinkOutlined,
  ReloadOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { JsonEditor } from '@/components/form';
import { parseOutboundLink } from '@/api/outboundLink';
import { HttpUtil, RandomUtil } from '@/utils';
import type { BaseInbound, ExtraProfile, JsonClientSummary } from './types';

interface SingleOutboundModalProps {
  open: boolean;
  mode: 'catalog' | 'custom';
  initial: ExtraProfile | null;
  baseInbounds: BaseInbound[];
  clients?: JsonClientSummary[];
  saving: boolean;
  onClose: () => void;
  onSave: (
    profile: ExtraProfile,
    originalId?: string,
    assignSubIds?: string[],
    assignMode?: 'all' | 'selected' | 'none',
  ) => Promise<boolean> | boolean;
}

const PROTOCOL_OPTIONS = [
  { value: 'vless', label: 'VLESS' },
  { value: 'hysteria', label: 'Hysteria2' },
  { value: 'trojan', label: 'Trojan' },
  { value: 'vmess', label: 'VMess' },
  { value: 'shadowsocks', label: 'Shadowsocks' },
  { value: 'socks', label: 'SOCKS5' },
  { value: 'http', label: 'HTTP' },
];

const NETWORK_OPTIONS = [
  { value: 'tcp', label: 'TCP (RAW)' },
  { value: 'xhttp', label: 'XHTTP (SplitHTTP)' },
  { value: 'grpc', label: 'gRPC' },
  { value: 'ws', label: 'WebSocket' },
  { value: 'httpupgrade', label: 'HTTPUpgrade' },
];

const SECURITY_OPTIONS = [
  { value: 'reality', label: 'Reality' },
  { value: 'tls', label: 'TLS' },
  { value: 'none', label: 'Без шифрования (none)' },
];

const FINGERPRINT_OPTIONS = [
  { value: 'chrome', label: 'chrome' },
  { value: 'firefox', label: 'firefox' },
  { value: 'safari', label: 'safari' },
  { value: 'edge', label: 'edge' },
  { value: 'ios', label: 'ios' },
  { value: 'android', label: 'android' },
  { value: 'random', label: 'random' },
  { value: 'randomized', label: 'randomized' },
  { value: '', label: 'По умолчанию' },
];

const FLOW_OPTIONS = [
  { value: 'xtls-rprx-vision', label: 'xtls-rprx-vision' },
  { value: 'xtls-rprx-vision-udp443', label: 'xtls-rprx-vision-udp443' },
  { value: '', label: 'Без flow' },
];

const SS_METHODS = [
  '2022-blake3-aes-128-gcm',
  '2022-blake3-aes-256-gcm',
  '2022-blake3-chacha20-poly1305',
  'aes-256-gcm',
  'aes-128-gcm',
  'chacha20-ietf-poly1305',
].map((m) => ({ value: m, label: m }));

const pretty = (v: unknown) => JSON.stringify(v, null, 2);

function genShortId(): string {
  return RandomUtil.randomSeq(16, { type: 'hex' });
}

function genSpiderX(): string {
  return `/${RandomUtil.randomLowerAndNum(8)}`;
}

function genSlug(prefix: string): string {
  return `${prefix}-${RandomUtil.randomLowerAndNum(6)}`;
}

export function createRandomizedOutbound(protocol = 'vless'): Record<string, unknown> {
  if (protocol === 'hysteria') {
    return {
      tag: 'proxy',
      protocol: 'hysteria',
      settings: {
        version: 2,
        address: '',
        port: 443,
      },
      streamSettings: {
        network: 'hysteria',
        security: 'tls',
        hysteriaSettings: {
          version: 2,
          auth: RandomUtil.randomSeq(16),
        },
        tlsSettings: {
          serverName: '',
          alpn: ['h3'],
          fingerprint: 'chrome',
        },
        finalmask: {
          quicParams: {
            congestion: 'bbr',
            debug: false,
          },
          udp: [
            {
              type: 'salamander',
              settings: {
                password: RandomUtil.randomSeq(24),
              },
            },
          ],
        },
      },
    };
  }
  if (protocol === 'trojan') {
    return {
      tag: 'proxy',
      protocol: 'trojan',
      settings: {
        address: '',
        port: 443,
        password: RandomUtil.randomSeq(16),
      },
      streamSettings: {
        network: 'tcp',
        security: 'tls',
        tlsSettings: {
          serverName: '',
          fingerprint: 'chrome',
          alpn: ['h2', 'http/1.1'],
        },
      },
    };
  }
  if (protocol === 'vmess') {
    return {
      tag: 'proxy',
      protocol: 'vmess',
      settings: {
        address: '',
        port: 443,
        id: RandomUtil.randomUUID(),
        security: 'auto',
      },
      streamSettings: {
        network: 'tcp',
        security: 'tls',
        tlsSettings: {
          serverName: '',
          fingerprint: 'chrome',
        },
      },
    };
  }
  if (protocol === 'shadowsocks') {
    const method = '2022-blake3-aes-128-gcm';
    return {
      tag: 'proxy',
      protocol: 'shadowsocks',
      settings: {
        address: '',
        port: 443,
        method,
        password: RandomUtil.randomShadowsocksPassword(method),
      },
    };
  }
  if (protocol === 'socks' || protocol === 'http') {
    return {
      tag: 'proxy',
      protocol,
      settings: {
        address: '',
        port: protocol === 'socks' ? 1080 : 8080,
      },
    };
  }
  return {
    tag: 'proxy',
    protocol: 'vless',
    settings: {
      address: '',
      port: 443,
      id: RandomUtil.randomUUID(),
      encryption: 'none',
      flow: 'xtls-rprx-vision',
    },
    streamSettings: {
      network: 'tcp',
      security: 'reality',
      realitySettings: {
        serverName: '',
        fingerprint: 'chrome',
        publicKey: '',
        shortId: genShortId(),
        spiderX: genSpiderX(),
      },
      tcpSettings: {
        header: { type: 'none' },
      },
    },
  };
}

function normalizeOutboundForForm(raw: Record<string, unknown>): Record<string, unknown> {
  const ob = structuredClone(raw);
  const proto = String(ob.protocol || 'vless');
  const settings = (ob.settings as Record<string, unknown> | undefined) ?? {};
  // Flatten legacy vnext for UI convenience
  if ((proto === 'vless' || proto === 'vmess') && Array.isArray(settings.vnext)) {
    const vn = (settings.vnext[0] as Record<string, unknown> | undefined) ?? {};
    const u = ((vn.users as Record<string, unknown>[] | undefined)?.[0]) ?? {};
    ob.settings = {
      address: vn.address ?? '',
      port: vn.port ?? 443,
      id: u.id ?? '',
      ...(proto === 'vless'
        ? { encryption: u.encryption ?? 'none', ...(u.flow ? { flow: u.flow } : {}) }
        : { security: u.security ?? 'auto' }),
    };
  }
  if (!ob.tag) ob.tag = 'proxy';
  return ob;
}

export default function SingleOutboundModal({
  open,
  mode,
  initial,
  baseInbounds,
  clients = [],
  saving,
  onClose,
  onSave,
}: SingleOutboundModalProps) {
  const [tab, setTab] = useState<'form' | 'json'>('form');
  const [id, setId] = useState('');
  const [remarks, setRemarks] = useState('');
  const [serverDescription, setServerDescription] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [assignMode, setAssignMode] = useState<'all' | 'selected' | 'none'>('all');
  const [position, setPosition] = useState('bottom');
  const [positionNumber, setPositionNumber] = useState(2);
  const [assignSubIds, setAssignSubIds] = useState<string[]>([]);

  const [ob, setOb] = useState<Record<string, unknown>>(() => createRandomizedOutbound('vless'));
  const [jsonText, setJsonText] = useState('');
  const [linkInput, setLinkInput] = useState('');
  const [importingLink, setImportingLink] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testNotice, setTestNotice] = useState<{ type: 'success' | 'error'; text: string }>();
  const [error, setError] = useState<string>();

  function updateOutbound(next: Record<string, unknown>) {
    setOb(next);
    setJsonText(pretty(next));
  }

  useEffect(() => {
    if (!open) return;
    setError(undefined);
    setTestNotice(undefined);
    setLinkInput('');
    setTab('form');
    if (initial) {
      setId(initial.id);
      setRemarks(initial.remarks);
      setServerDescription(initial.serverDescription || '');
      setEnabled(initial.enabled);
      const posVal = initial.position || 'bottom';
      if (posVal.startsWith('pos:')) {
        setPosition('custom_num');
        setPositionNumber(Math.max(1, Number(posVal.slice(4)) || 1));
      } else {
        setPosition(posVal);
        setPositionNumber(2);
      }
      const currentlyUsing = clients
        .filter((c) => c.effectiveItems.some((it) => it.key === `extra:${initial.id}`))
        .map((c) => c.subId);
      if (initial.defaultForNew !== false) {
        setAssignMode('all');
        setAssignSubIds(currentlyUsing);
      } else if (currentlyUsing.length > 0) {
        setAssignMode('selected');
        setAssignSubIds(currentlyUsing);
      } else {
        setAssignMode('none');
        setAssignSubIds([]);
      }
      const primary =
        initial.outbounds.find((o) => o.protocol !== 'freedom' && o.protocol !== 'blackhole') ??
        initial.outbounds[0] ??
        createRandomizedOutbound('vless');
      updateOutbound(normalizeOutboundForForm(primary));
    } else {
      setId(genSlug(mode === 'custom' ? 'ob' : 'node'));
      setRemarks('');
      setServerDescription('');
      setEnabled(true);
      setAssignMode('selected');
      setPosition('bottom');
      setPositionNumber(2);
      setAssignSubIds([]);
      updateOutbound(createRandomizedOutbound('vless'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial, mode]);

  const positionOptions = useMemo(() => {
    const opts = [
      { value: 'custom_num', label: 'Точный номер позиции (цифрой)' },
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

  const protocol = String(ob.protocol || 'vless');
  const settings = (ob.settings as Record<string, unknown> | undefined) ?? {};
  const stream = (ob.streamSettings as Record<string, unknown> | undefined) ?? {};
  const network = String(stream.network || (protocol === 'hysteria' ? 'hysteria' : 'tcp'));
  const security = String(stream.security || (protocol === 'hysteria' ? 'tls' : 'none'));
  const reality = (stream.realitySettings as Record<string, unknown> | undefined) ?? {};
  const tls = (stream.tlsSettings as Record<string, unknown> | undefined) ?? {};
  const hySettings = (stream.hysteriaSettings as Record<string, unknown> | undefined) ?? {};
  const finalmask = (stream.finalmask as Record<string, unknown> | undefined) ?? {};
  const udpMasks = (finalmask.udp as Record<string, unknown>[] | undefined) ?? [];
  const salamanderMask = udpMasks.find((m) => m?.type === 'salamander');
  const salamanderPwd = String(
    ((salamanderMask?.settings as Record<string, unknown> | undefined)?.password as string) || '',
  );
  const grpc = (stream.grpcSettings as Record<string, unknown> | undefined) ?? {};
  const ws = (stream.wsSettings as Record<string, unknown> | undefined) ?? {};
  const xhttp = (stream.xhttpSettings as Record<string, unknown> | undefined) ?? {};
  const httpup = (stream.httpupgradeSettings as Record<string, unknown> | undefined) ?? {};

  function patchSettings(patch: Record<string, unknown>) {
    updateOutbound({
      ...ob,
      settings: { ...settings, ...patch },
    });
  }

  function patchStream(patch: Record<string, unknown>) {
    updateOutbound({
      ...ob,
      streamSettings: { ...stream, ...patch },
    });
  }

  function patchReality(patch: Record<string, unknown>) {
    patchStream({
      security: 'reality',
      realitySettings: { ...reality, ...patch },
    });
  }

  function patchTls(patch: Record<string, unknown>) {
    patchStream({
      security: 'tls',
      tlsSettings: { ...tls, ...patch },
    });
  }

  function handleProtocolChange(nextProto: string) {
    const fresh = createRandomizedOutbound(nextProto);
    const prevAddr = String(settings.address || '');
    const prevPort = Number(settings.port || 443);
    if (prevAddr) {
      (fresh.settings as Record<string, unknown>).address = prevAddr;
      (fresh.settings as Record<string, unknown>).port = prevPort;
    }
    fresh.tag = ob.tag || 'proxy';
    updateOutbound(fresh);
  }

  function handleSecurityChange(nextSec: string) {
    const nextStream: Record<string, unknown> = { ...stream, security: nextSec };
    if (nextSec === 'reality') {
      delete nextStream.tlsSettings;
      nextStream.realitySettings = {
        serverName: String(reality.serverName || tls.serverName || ''),
        fingerprint: String(reality.fingerprint || tls.fingerprint || 'chrome'),
        publicKey: String(reality.publicKey || ''),
        shortId: String(reality.shortId || genShortId()),
        spiderX: String(reality.spiderX || genSpiderX()),
      };
    } else if (nextSec === 'tls') {
      delete nextStream.realitySettings;
      nextStream.tlsSettings = {
        serverName: String(tls.serverName || reality.serverName || ''),
        fingerprint: String(tls.fingerprint || reality.fingerprint || 'chrome'),
        alpn: Array.isArray(tls.alpn)
          ? tls.alpn
          : protocol === 'hysteria'
            ? ['h3']
            : ['h2', 'http/1.1'],
      };
    } else {
      delete nextStream.realitySettings;
      delete nextStream.tlsSettings;
    }
    updateOutbound({ ...ob, streamSettings: nextStream });
  }

  function handleNetworkChange(nextNet: string) {
    const nextStream: Record<string, unknown> = {
      network: nextNet,
      security,
      ...(security === 'reality' ? { realitySettings: reality } : {}),
      ...(security === 'tls' ? { tlsSettings: tls } : {}),
      ...(stream.finalmask ? { finalmask: stream.finalmask } : {}),
    };
    if (nextNet === 'tcp') nextStream.tcpSettings = { header: { type: 'none' } };
    else if (nextNet === 'grpc')
      nextStream.grpcSettings = { serviceName: String(grpc.serviceName || ''), mode: 'gun' };
    else if (nextNet === 'ws')
      nextStream.wsSettings = { path: String(ws.path || '/'), host: String(ws.host || '') };
    else if (nextNet === 'xhttp')
      nextStream.xhttpSettings = {
        path: String(xhttp.path || '/'),
        host: String(xhttp.host || ''),
        mode: String(xhttp.mode || 'auto'),
      };
    else if (nextNet === 'httpupgrade')
      nextStream.httpupgradeSettings = {
        path: String(httpup.path || '/'),
        host: String(httpup.host || ''),
      };
    updateOutbound({ ...ob, streamSettings: nextStream });
  }

  function handleSalamanderPassword(pwd: string) {
    const trimmed = pwd.trim();
    const otherUdp = udpMasks.filter((m) => m?.type !== 'salamander');
    if (!trimmed) {
      const nextFm = { ...finalmask };
      if (otherUdp.length > 0) nextFm.udp = otherUdp;
      else delete nextFm.udp;
      patchStream({ finalmask: Object.keys(nextFm).length > 0 ? nextFm : undefined });
      return;
    }
    patchStream({
      finalmask: {
        ...finalmask,
        quicParams: (finalmask.quicParams as Record<string, unknown> | undefined) ?? {
          congestion: 'bbr',
          debug: false,
        },
        udp: [...otherUdp, { type: 'salamander', settings: { password: trimmed } }],
      },
    });
  }

  function regenerateAllRandom() {
    const next = structuredClone(ob);
    const st = (next.settings as Record<string, unknown> | undefined) ?? {};
    const ss = (next.streamSettings as Record<string, unknown> | undefined) ?? {};
    if (protocol === 'vless' || protocol === 'vmess') {
      st.id = RandomUtil.randomUUID();
    } else if (protocol === 'trojan') {
      st.password = RandomUtil.randomSeq(16);
    } else if (protocol === 'shadowsocks') {
      st.password = RandomUtil.randomShadowsocksPassword(
        String(st.method || '2022-blake3-aes-128-gcm'),
      );
    }
    if (protocol === 'hysteria') {
      ss.hysteriaSettings = {
        ...((ss.hysteriaSettings as Record<string, unknown> | undefined) ?? { version: 2 }),
        auth: RandomUtil.randomSeq(16),
      };
      if (salamanderPwd) {
        const fm = (ss.finalmask as Record<string, unknown> | undefined) ?? {};
        const rest = ((fm.udp as Record<string, unknown>[] | undefined) ?? []).filter(
          (m) => m?.type !== 'salamander',
        );
        ss.finalmask = {
          ...fm,
          udp: [...rest, { type: 'salamander', settings: { password: RandomUtil.randomSeq(24) } }],
        };
      }
    }
    if (ss.security === 'reality') {
      const rs = (ss.realitySettings as Record<string, unknown> | undefined) ?? {};
      ss.realitySettings = {
        ...rs,
        shortId: genShortId(),
        spiderX: genSpiderX(),
      };
    }
    next.settings = st;
    if (Object.keys(ss).length > 0) next.streamSettings = ss;
    updateOutbound(next);
  }

  async function handleImportLink() {
    const raw = linkInput.trim();
    if (!raw) return;
    setImportingLink(true);
    setError(undefined);
    const res = await parseOutboundLink(raw, { includeProxy: true });
    setImportingLink(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    const parsed = normalizeOutboundForForm(res.outbound);
    if (!remarks.trim() && parsed.tag && parsed.tag !== 'proxy') {
      setRemarks(String(parsed.tag));
    }
    parsed.tag = 'proxy';
    updateOutbound(parsed);
    setLinkInput('');
  }

  function parseActiveOutbound(): Record<string, unknown> | null {
    if (tab === 'form') return ob;
    try {
      const parsed = JSON.parse(jsonText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setError('JSON должен быть объектом аутбаунда (например { "protocol": "vless", ... }).');
        return null;
      }
      return parsed as Record<string, unknown>;
    } catch {
      setError('Синтаксическая ошибка в JSON аутбаунда.');
      return null;
    }
  }

  function handleTabChange(next: string) {
    const target = next as 'form' | 'json';
    if (tab === 'json' && target === 'form') {
      const parsed = parseActiveOutbound();
      if (!parsed) return;
      setOb(normalizeOutboundForForm(parsed));
      setError(undefined);
    } else if (tab === 'form' && target === 'json') {
      setJsonText(pretty(ob));
    }
    setTab(target);
  }

  async function handleTestXray() {
    setError(undefined);
    setTestNotice(undefined);
    const active = parseActiveOutbound();
    if (!active) return;
    setTesting(true);
    const testCfg = {
      remarks: remarks.trim() || 'Test',
      ...(serverDescription.trim() ? { meta: { serverDescription: serverDescription.trim() } } : {}),
      outbounds: [
        active,
        { protocol: 'freedom', tag: 'direct' },
        { protocol: 'blackhole', tag: 'block' },
      ],
    };
    const res = await HttpUtil.post(
      '/panel/json-routing/profile',
      { action: 'test_config', config: testCfg },
      { headers: { 'Content-Type': 'application/json' }, silent: true, timeout: 25000 },
    );
    setTesting(false);
    if (res.success) {
      setTestNotice({ type: 'success', text: res.msg || 'Проверка Xray пройдена без ошибок.' });
    } else {
      setTestNotice({ type: 'error', text: res.msg || 'Xray отклонил конфигурацию.' });
    }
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
      setError('Укажите отображаемое название аутбаунда (remarks).');
      return;
    }
    const active = parseActiveOutbound();
    if (!active) return;
    const primary = structuredClone(active);
    if (!primary.tag) primary.tag = 'proxy';

    const resolvedPosition =
      position === 'custom_num' ? `pos:${Math.max(1, Math.round(positionNumber || 1))}` : position;
    const profile: ExtraProfile = {
      id: cleanId,
      enabled,
      defaultForNew: mode === 'catalog' ? assignMode === 'all' : undefined,
      remarks: cleanRemarks,
      serverDescription: serverDescription.trim() || undefined,
      position: mode === 'catalog' ? resolvedPosition : undefined,
      outbounds: [
        primary,
        { protocol: 'freedom', tag: 'direct' },
        { protocol: 'blackhole', tag: 'block' },
      ],
    };
    const ok = await onSave(
      profile,
      initial?.id,
      mode === 'catalog' ? assignSubIds : undefined,
      mode === 'catalog' ? assignMode : undefined,
    );
    if (ok) onClose();
  }

  const streamSupported = !['shadowsocks', 'socks', 'http', 'freedom', 'blackhole'].includes(
    protocol,
  );
  const descLen = serverDescription.trim().length;

  return (
    <Modal
      open={open}
      title={
        <Space>
          <ThunderboltOutlined />
          <span>
            {initial
              ? `Редактировать аутбаунд: ${initial.remarks}`
              : mode === 'custom'
                ? 'Новый персональный аутбаунд'
                : 'Новый JSON-аутбаунд'}
          </span>
        </Space>
      }
      width={900}
      onCancel={onClose}
      destroyOnHidden
      styles={{ body: { maxHeight: '76vh', overflowY: 'auto', paddingTop: 12 } }}
      footer={
        <div className="jsub-toolbar" style={{ marginBottom: 0 }}>
          <Space>
            <Button icon={<ReloadOutlined />} onClick={regenerateAllRandom}>
              Рандом UUID / ShortId / SpiderX
            </Button>
            <Button
              icon={<CheckCircleOutlined />}
              loading={testing}
              onClick={() => void handleTestXray()}
            >
              Проверить в Xray
            </Button>
          </Space>
          <Space>
            <Button onClick={onClose}>Отмена</Button>
            <Button type="primary" loading={saving} onClick={() => void handleSubmit()}>
              Сохранить аутбаунд
            </Button>
          </Space>
        </div>
      }
    >
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        {error && <Alert type="error" showIcon title={error} />}
        {testNotice && (
          <Alert
            type={testNotice.type}
            showIcon
            closable
            onClose={() => setTestNotice(undefined)}
            title={testNotice.text}
          />
        )}

        <Row gutter={[12, 12]}>
          <Col xs={24} md={10}>
            <Typography.Text strong>Название в подписке (remarks)</Typography.Text>
            <Input
              style={{ marginTop: 4 }}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="🇳🇱 Нидерланды [TCP]"
            />
          </Col>
          <Col xs={24} md={8}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <Typography.Text strong>Подпись в Happ (meta)</Typography.Text>
              <Typography.Text type={descLen > 30 ? 'warning' : 'secondary'} style={{ fontSize: 12 }}>
                {descLen}/30
              </Typography.Text>
            </div>
            <Input
              style={{ marginTop: 4 }}
              value={serverDescription}
              onChange={(e) => setServerDescription(e.target.value)}
              placeholder="напр. Не пингуется, но работает"
              maxLength={60}
            />
          </Col>
          <Col xs={24} md={6}>
            <Typography.Text strong>ID</Typography.Text>
            <Input
              style={{ marginTop: 4 }}
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder="nl-tcp"
              disabled={Boolean(initial)}
            />
          </Col>
        </Row>

        {mode === 'catalog' && (
          <Row gutter={[12, 12]} align="middle">
            <Col xs={24} md={position === 'custom_num' ? 8 : 10}>
              <Typography.Text strong>Позиция в подписке</Typography.Text>
              <Select
                style={{ width: '100%', marginTop: 4 }}
                value={position}
                options={positionOptions}
                onChange={setPosition}
              />
            </Col>
            {position === 'custom_num' && (
              <Col xs={12} md={4}>
                <Typography.Text strong>Номер #</Typography.Text>
                <InputNumber
                  min={1}
                  max={50}
                  style={{ width: '100%', marginTop: 4 }}
                  value={positionNumber}
                  onChange={(v) => setPositionNumber(Number(v || 1))}
                />
              </Col>
            )}
            <Col xs={24} md={position === 'custom_num' ? 12 : 14}>
              <Typography.Text strong>Кому выдавать аутбаунд</Typography.Text>
              <div style={{ marginTop: 4 }}>
                <Segmented
                  block
                  value={assignMode}
                  onChange={(v) => setAssignMode(v as 'all' | 'selected' | 'none')}
                  options={[
                    { label: 'Всем (и новым)', value: 'all' },
                    { label: 'Только выбранным', value: 'selected' },
                    { label: 'Никому (в каталог)', value: 'none' },
                  ]}
                />
              </div>
            </Col>
            {assignMode === 'selected' && (
              <Col xs={24}>
                <Typography.Text strong>
                  Выберите клиентов (остальные этот аутбаунд НЕ получат)
                </Typography.Text>
                <Select
                  mode="multiple"
                  allowClear
                  style={{ width: '100%', marginTop: 4 }}
                  placeholder="Выберите одного или нескольких клиентов..."
                  value={assignSubIds}
                  onChange={setAssignSubIds}
                  options={clients.map((c) => ({ label: c.email, value: c.subId }))}
                />
              </Col>
            )}
            <Col xs={24}>
              <Space>
                <Switch checked={enabled} onChange={setEnabled} />
                <span>Аутбаунд активен</span>
              </Space>
            </Col>
          </Row>
        )}

        <Tabs
          activeKey={tab}
          onChange={handleTabChange}
          items={[
            {
              key: 'form',
              label: (
                <Space size={6}>
                  <FormOutlined />
                  <span>Параметры аутбаунда</span>
                </Space>
              ),
              children: (
                <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
                  <div className="jsub-order-row" style={{ gap: 8 }}>
                    <LinkOutlined style={{ opacity: 0.7 }} />
                    <Input
                      value={linkInput}
                      onChange={(e) => setLinkInput(e.target.value)}
                      placeholder="Быстрый импорт из ссылки: vless://... hy2://... trojan://... vmess://... ss://..."
                      onPressEnter={() => void handleImportLink()}
                    />
                    <Button
                      loading={importingLink}
                      disabled={!linkInput.trim()}
                      onClick={() => void handleImportLink()}
                    >
                      Импорт ссылки
                    </Button>
                  </div>

                  <Row gutter={[12, 12]}>
                    <Col xs={24} md={8}>
                      <Typography.Text strong>Протокол</Typography.Text>
                      <Select
                        style={{ width: '100%', marginTop: 4 }}
                        value={protocol}
                        options={PROTOCOL_OPTIONS}
                        onChange={handleProtocolChange}
                      />
                    </Col>
                    <Col xs={16} md={10}>
                      <Typography.Text strong>Адрес (IP / домен)</Typography.Text>
                      <Input
                        style={{ marginTop: 4 }}
                        value={String(settings.address || '')}
                        onChange={(e) => patchSettings({ address: e.target.value })}
                        placeholder="de1.example.com или IP"
                      />
                    </Col>
                    <Col xs={8} md={6}>
                      <Typography.Text strong>Порт</Typography.Text>
                      <InputNumber
                        style={{ width: '100%', marginTop: 4 }}
                        min={1}
                        max={65535}
                        value={Number(settings.port || 443)}
                        onChange={(v) => patchSettings({ port: Number(v || 443) })}
                      />
                    </Col>
                  </Row>

                  {(protocol === 'vless' || protocol === 'vmess') && (
                    <Row gutter={[12, 12]}>
                      <Col xs={24} md={12}>
                        <Typography.Text strong>UUID (ID)</Typography.Text>
                        <Space.Compact style={{ width: '100%', marginTop: 4 }}>
                          <Input
                            value={String(settings.id || '')}
                            onChange={(e) => patchSettings({ id: e.target.value })}
                            placeholder="UUID"
                          />
                          <Tooltip title="Сгенерировать новый UUID">
                            <Button
                              icon={<ReloadOutlined />}
                              onClick={() => patchSettings({ id: RandomUtil.randomUUID() })}
                            />
                          </Tooltip>
                        </Space.Compact>
                      </Col>
                      {protocol === 'vless' ? (
                        <>
                          <Col xs={12} md={6}>
                            <Typography.Text strong>Flow</Typography.Text>
                            <Select
                              style={{ width: '100%', marginTop: 4 }}
                              value={String(settings.flow || '')}
                              options={FLOW_OPTIONS}
                              onChange={(v) => {
                                const nextSt = { ...settings };
                                if (v) nextSt.flow = v;
                                else delete nextSt.flow;
                                updateOutbound({ ...ob, settings: nextSt });
                              }}
                            />
                          </Col>
                          <Col xs={12} md={6}>
                            <Typography.Text strong>Encryption</Typography.Text>
                            <Input
                              style={{ marginTop: 4 }}
                              value={String(settings.encryption || 'none')}
                              onChange={(e) => patchSettings({ encryption: e.target.value || 'none' })}
                            />
                          </Col>
                        </>
                      ) : (
                        <Col xs={24} md={12}>
                          <Typography.Text strong>Security</Typography.Text>
                          <Select
                            style={{ width: '100%', marginTop: 4 }}
                            value={String(settings.security || 'auto')}
                            options={['auto', 'aes-128-gcm', 'chacha20-poly1305', 'none'].map(
                              (v) => ({ value: v, label: v }),
                            )}
                            onChange={(v) => patchSettings({ security: v })}
                          />
                        </Col>
                      )}
                    </Row>
                  )}

                  {protocol === 'trojan' && (
                    <Row gutter={[12, 12]}>
                      <Col xs={24} md={14}>
                        <Typography.Text strong>Пароль Trojan</Typography.Text>
                        <Space.Compact style={{ width: '100%', marginTop: 4 }}>
                          <Input
                            value={String(settings.password || '')}
                            onChange={(e) => patchSettings({ password: e.target.value })}
                          />
                          <Button
                            icon={<ReloadOutlined />}
                            onClick={() => patchSettings({ password: RandomUtil.randomSeq(16) })}
                          />
                        </Space.Compact>
                      </Col>
                    </Row>
                  )}

                  {protocol === 'shadowsocks' && (
                    <Row gutter={[12, 12]}>
                      <Col xs={24} md={10}>
                        <Typography.Text strong>Метод шифрования</Typography.Text>
                        <Select
                          style={{ width: '100%', marginTop: 4 }}
                          value={String(settings.method || '2022-blake3-aes-128-gcm')}
                          options={SS_METHODS}
                          onChange={(m) =>
                            patchSettings({
                              method: m,
                              password: RandomUtil.randomShadowsocksPassword(m),
                            })
                          }
                        />
                      </Col>
                      <Col xs={24} md={14}>
                        <Typography.Text strong>Пароль Shadowsocks</Typography.Text>
                        <Space.Compact style={{ width: '100%', marginTop: 4 }}>
                          <Input
                            value={String(settings.password || '')}
                            onChange={(e) => patchSettings({ password: e.target.value })}
                          />
                          <Button
                            icon={<ReloadOutlined />}
                            onClick={() =>
                              patchSettings({
                                password: RandomUtil.randomShadowsocksPassword(
                                  String(settings.method || '2022-blake3-aes-128-gcm'),
                                ),
                              })
                            }
                          />
                        </Space.Compact>
                      </Col>
                    </Row>
                  )}

                  {protocol === 'hysteria' && (
                    <Row gutter={[12, 12]}>
                      <Col xs={24} md={12}>
                        <Typography.Text strong>Hysteria2 Auth</Typography.Text>
                        <Space.Compact style={{ width: '100%', marginTop: 4 }}>
                          <Input
                            value={String(hySettings.auth || '')}
                            onChange={(e) =>
                              patchStream({
                                hysteriaSettings: { ...hySettings, version: 2, auth: e.target.value },
                              })
                            }
                          />
                          <Button
                            icon={<ReloadOutlined />}
                            onClick={() =>
                              patchStream({
                                hysteriaSettings: {
                                  ...hySettings,
                                  version: 2,
                                  auth: RandomUtil.randomSeq(16),
                                },
                              })
                            }
                          />
                        </Space.Compact>
                      </Col>
                      <Col xs={24} md={12}>
                        <Typography.Text strong>Salamander пароль (FinalMask, опц.)</Typography.Text>
                        <Space.Compact style={{ width: '100%', marginTop: 4 }}>
                          <Input
                            value={salamanderPwd}
                            onChange={(e) => handleSalamanderPassword(e.target.value)}
                            placeholder="Оставьте пустым без обфускации"
                          />
                          <Button
                            icon={<ReloadOutlined />}
                            onClick={() => handleSalamanderPassword(RandomUtil.randomSeq(24))}
                          />
                        </Space.Compact>
                      </Col>
                    </Row>
                  )}

                  {streamSupported && (
                    <>
                      <Divider style={{ margin: '6px 0' }} />
                      <Row gutter={[12, 12]}>
                        {protocol !== 'hysteria' && (
                          <Col xs={12} md={8}>
                            <Typography.Text strong>Транспорт (network)</Typography.Text>
                            <Select
                              style={{ width: '100%', marginTop: 4 }}
                              value={network}
                              options={NETWORK_OPTIONS}
                              onChange={handleNetworkChange}
                            />
                          </Col>
                        )}
                        <Col xs={12} md={8}>
                          <Typography.Text strong>Безопасность</Typography.Text>
                          <Select
                            style={{ width: '100%', marginTop: 4 }}
                            value={security}
                            options={
                              protocol === 'hysteria'
                                ? [{ value: 'tls', label: 'TLS (QUIC)' }]
                                : SECURITY_OPTIONS
                            }
                            onChange={handleSecurityChange}
                          />
                        </Col>
                        <Col xs={24} md={8}>
                          <Typography.Text strong>Tag аутбаунда</Typography.Text>
                          <Input
                            style={{ marginTop: 4 }}
                            value={String(ob.tag || 'proxy')}
                            onChange={(e) => updateOutbound({ ...ob, tag: e.target.value || 'proxy' })}
                          />
                        </Col>
                      </Row>

                      {network === 'grpc' && (
                        <Row gutter={[12, 12]}>
                          <Col xs={16} md={14}>
                            <Typography.Text strong>gRPC serviceName</Typography.Text>
                            <Input
                              style={{ marginTop: 4 }}
                              value={String(grpc.serviceName || '')}
                              onChange={(e) =>
                                patchStream({ grpcSettings: { ...grpc, serviceName: e.target.value } })
                              }
                            />
                          </Col>
                          <Col xs={8} md={10}>
                            <Typography.Text strong>Режим (mode)</Typography.Text>
                            <Select
                              style={{ width: '100%', marginTop: 4 }}
                              value={String(grpc.mode || 'gun')}
                              options={[
                                { value: 'gun', label: 'gun' },
                                { value: 'multi', label: 'multi' },
                              ]}
                              onChange={(v) =>
                                patchStream({ grpcSettings: { ...grpc, mode: v } })
                              }
                            />
                          </Col>
                        </Row>
                      )}

                      {(network === 'ws' || network === 'xhttp' || network === 'httpupgrade') && (
                        <Row gutter={[12, 12]}>
                          <Col xs={12} md={10}>
                            <Typography.Text strong>Path</Typography.Text>
                            <Input
                              style={{ marginTop: 4 }}
                              value={String(
                                (network === 'ws'
                                  ? ws.path
                                  : network === 'xhttp'
                                    ? xhttp.path
                                    : httpup.path) || '/',
                              )}
                              onChange={(e) => {
                                const key = `${network}Settings`;
                                const cur = (stream[key] as Record<string, unknown> | undefined) ?? {};
                                patchStream({ [key]: { ...cur, path: e.target.value } });
                              }}
                            />
                          </Col>
                          <Col xs={12} md={10}>
                            <Typography.Text strong>Host</Typography.Text>
                            <Input
                              style={{ marginTop: 4 }}
                              value={String(
                                (network === 'ws'
                                  ? ws.host
                                  : network === 'xhttp'
                                    ? xhttp.host
                                    : httpup.host) || '',
                              )}
                              onChange={(e) => {
                                const key = `${network}Settings`;
                                const cur = (stream[key] as Record<string, unknown> | undefined) ?? {};
                                patchStream({ [key]: { ...cur, host: e.target.value } });
                              }}
                            />
                          </Col>
                          {network === 'xhttp' && (
                            <Col xs={24} md={4}>
                              <Typography.Text strong>Mode</Typography.Text>
                              <Select
                                style={{ width: '100%', marginTop: 4 }}
                                value={String(xhttp.mode || 'auto')}
                                options={['auto', 'packet-up', 'stream-up', 'stream-one'].map((m) => ({
                                  value: m,
                                  label: m,
                                }))}
                                onChange={(v) =>
                                  patchStream({ xhttpSettings: { ...xhttp, mode: v } })
                                }
                              />
                            </Col>
                          )}
                        </Row>
                      )}

                      {security === 'reality' && (
                        <Row gutter={[12, 12]}>
                          <Col xs={24} md={12}>
                            <Typography.Text strong>SNI (serverName)</Typography.Text>
                            <Input
                              style={{ marginTop: 4 }}
                              value={String(reality.serverName || '')}
                              onChange={(e) => patchReality({ serverName: e.target.value })}
                              placeholder="example.com"
                            />
                          </Col>
                          <Col xs={24} md={12}>
                            <Typography.Text strong>uTLS (fingerprint)</Typography.Text>
                            <Select
                              style={{ width: '100%', marginTop: 4 }}
                              value={String(reality.fingerprint || 'chrome')}
                              options={FINGERPRINT_OPTIONS}
                              onChange={(v) => patchReality({ fingerprint: v })}
                            />
                          </Col>
                          <Col xs={24} md={12}>
                            <Typography.Text strong>ShortId</Typography.Text>
                            <Space.Compact style={{ width: '100%', marginTop: 4 }}>
                              <Input
                                value={String(reality.shortId || '')}
                                onChange={(e) => patchReality({ shortId: e.target.value })}
                              />
                              <Tooltip title="Сгенерировать ShortId">
                                <Button
                                  icon={<ReloadOutlined />}
                                  onClick={() => patchReality({ shortId: genShortId() })}
                                />
                              </Tooltip>
                            </Space.Compact>
                          </Col>
                          <Col xs={24} md={12}>
                            <Typography.Text strong>SpiderX</Typography.Text>
                            <Space.Compact style={{ width: '100%', marginTop: 4 }}>
                              <Input
                                value={String(reality.spiderX || '')}
                                onChange={(e) => patchReality({ spiderX: e.target.value })}
                              />
                              <Tooltip title="Сгенерировать SpiderX">
                                <Button
                                  icon={<ReloadOutlined />}
                                  onClick={() => patchReality({ spiderX: genSpiderX() })}
                                />
                              </Tooltip>
                            </Space.Compact>
                          </Col>
                          <Col xs={24}>
                            <Typography.Text strong>Public Key (PBK)</Typography.Text>
                            <Input
                              style={{ marginTop: 4 }}
                              value={String(reality.publicKey || '')}
                              onChange={(e) => patchReality({ publicKey: e.target.value })}
                              placeholder="Публичный ключ Reality сервера"
                            />
                          </Col>
                        </Row>
                      )}

                      {security === 'tls' && (
                        <Row gutter={[12, 12]}>
                          <Col xs={24} md={10}>
                            <Typography.Text strong>SNI (serverName)</Typography.Text>
                            <Input
                              style={{ marginTop: 4 }}
                              value={String(tls.serverName || '')}
                              onChange={(e) => patchTls({ serverName: e.target.value })}
                              placeholder="example.com"
                            />
                          </Col>
                          <Col xs={12} md={7}>
                            <Typography.Text strong>uTLS (fingerprint)</Typography.Text>
                            <Select
                              style={{ width: '100%', marginTop: 4 }}
                              value={String(tls.fingerprint || '')}
                              options={FINGERPRINT_OPTIONS}
                              onChange={(v) => patchTls({ fingerprint: v })}
                            />
                          </Col>
                          <Col xs={12} md={7}>
                            <Typography.Text strong>ALPN</Typography.Text>
                            <Select
                              mode="tags"
                              style={{ width: '100%', marginTop: 4 }}
                              value={Array.isArray(tls.alpn) ? (tls.alpn as string[]) : []}
                              options={['h3', 'h2', 'http/1.1'].map((a) => ({ value: a, label: a }))}
                              onChange={(v) => patchTls({ alpn: v })}
                            />
                          </Col>
                          <Col xs={24} md={18}>
                            <Typography.Text strong>Pinned SHA256 (опционально)</Typography.Text>
                            <Input
                              style={{ marginTop: 4 }}
                              value={String(tls.pinnedPeerCertSha256 || '')}
                              onChange={(e) => {
                                const val = e.target.value.trim();
                                const nextTls = { ...tls };
                                if (val) nextTls.pinnedPeerCertSha256 = val;
                                else delete nextTls.pinnedPeerCertSha256;
                                patchStream({ security: 'tls', tlsSettings: nextTls });
                              }}
                              placeholder="AA:BB:CC:..."
                            />
                          </Col>
                          <Col xs={24} md={6} style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 4 }}>
                            <Space>
                              <Switch
                                checked={Boolean(tls.allowInsecure)}
                                onChange={(v) => patchTls({ allowInsecure: v })}
                              />
                              <span>allowInsecure</span>
                            </Space>
                          </Col>
                        </Row>
                      )}
                    </>
                  )}
                </Space>
              ),
            },
            {
              key: 'json',
              label: (
                <Space size={6}>
                  <CodeOutlined />
                  <span>JSON аутбаунда</span>
                  <Tag>{protocol}</Tag>
                </Space>
              ),
              children: (
                <Space orientation="vertical" size="small" style={{ width: '100%' }}>
                  <Typography.Text type="secondary">
                    Редактируйте JSON напрямую — при переключении обратно на «Параметры аутбаунда» поля синхронизируются. Системные <code>direct</code> и <code>block</code> добавятся автоматически.
                  </Typography.Text>
                  <JsonEditor
                    value={jsonText}
                    onChange={setJsonText}
                    minHeight="360px"
                    maxHeight="54vh"
                  />
                </Space>
              ),
            },
          ]}
        />
      </Space>
    </Modal>
  );
}
