import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Col,
  Collapse,
  Drawer,
  Input,
  Row,
  Select,
  Space,
  Switch,
  Typography,
} from 'antd';
import { ImportOutlined } from '@ant-design/icons';
import { JsonEditor } from '@/components/form';
import { HttpUtil } from '@/utils';
import type { BaseInbound, ExtraProfile, ExtractedProfile } from './types';

interface ExtraProfileDrawerProps {
  open: boolean;
  mode: 'catalog' | 'custom';
  initial: ExtraProfile | null;
  baseInbounds: BaseInbound[];
  saving: boolean;
  onClose: () => void;
  onSave: (profile: ExtraProfile, originalId?: string) => Promise<boolean> | boolean;
}

const DEFAULT_OUTBOUNDS = [
  {
    protocol: 'vless',
    settings: {
      address: 'example.com',
      port: 443,
      id: '00000000-0000-0000-0000-000000000000',
      encryption: 'none',
      flow: 'xtls-rprx-vision',
    },
    streamSettings: {
      network: 'tcp',
      security: 'reality',
      realitySettings: {
        fingerprint: 'firefox',
        publicKey: '',
        serverName: 'example.com',
        shortId: '',
      },
    },
    tag: 'proxy',
  },
  { protocol: 'freedom', tag: 'direct' },
  { protocol: 'blackhole', tag: 'block' },
];

const pretty = (v: unknown) => JSON.stringify(v, null, 2);

function slugifyId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 7)}`;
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
  const [id, setId] = useState('');
  const [remarks, setRemarks] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [defaultForNew, setDefaultForNew] = useState(true);
  const [position, setPosition] = useState('bottom');
  const [bodyJson, setBodyJson] = useState('');
  const [importRaw, setImportRaw] = useState('');
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!open) return;
    setError(undefined);
    setImportRaw('');
    if (initial) {
      setId(initial.id);
      setRemarks(initial.remarks);
      setEnabled(initial.enabled);
      setDefaultForNew(initial.defaultForNew ?? true);
      setPosition(initial.position || 'bottom');
      const payload: Record<string, unknown> = { outbounds: initial.outbounds };
      if (initial.observatory) payload.observatory = initial.observatory;
      if (initial.burstObservatory) payload.burstObservatory = initial.burstObservatory;
      if (initial.balancer) payload.balancer = initial.balancer;
      setBodyJson(pretty(payload));
    } else {
      setId(slugifyId(mode === 'custom' ? 'custom' : 'node'));
      setRemarks('');
      setEnabled(true);
      setDefaultForNew(true);
      setPosition('bottom');
      setBodyJson(pretty({ outbounds: DEFAULT_OUTBOUNDS }));
    }
  }, [open, initial, mode]);

  const positionOptions = [
    { value: 'top', label: 'Вверху (после Автовыбора)' },
    ...baseInbounds.map((ib) => ({
      value: `after:${ib.remark}`,
      label: `После «${ib.remark}»`,
    })),
    { value: 'bottom', label: 'В самом низу' },
  ];
  if (position && !positionOptions.some((o) => o.value === position)) {
    positionOptions.push({ value: position, label: position });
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
    const payload: Record<string, unknown> = { outbounds: res.obj.outbounds };
    if (res.obj.observatory) payload.observatory = res.obj.observatory;
    if (res.obj.burstObservatory) payload.burstObservatory = res.obj.burstObservatory;
    if (res.obj.balancer) payload.balancer = res.obj.balancer;
    setBodyJson(pretty(payload));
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
    let parsed: Record<string, unknown>;
    try {
      const val = JSON.parse(bodyJson);
      if (Array.isArray(val)) {
        parsed = { outbounds: val };
      } else if (val && typeof val === 'object') {
        parsed = val as Record<string, unknown>;
      } else {
        throw new Error('bad');
      }
    } catch {
      setError('Исправьте синтаксис JSON в блоке аутбаундов.');
      return;
    }
    if (!Array.isArray(parsed.outbounds) || parsed.outbounds.length === 0) {
      setError('Укажите непустой массив "outbounds".');
      return;
    }
    const next: ExtraProfile = {
      id: cleanId,
      remarks: cleanRemarks,
      enabled,
      defaultForNew: mode === 'catalog' ? defaultForNew : undefined,
      position: mode === 'catalog' ? position : undefined,
      outbounds: parsed.outbounds as Record<string, unknown>[],
      observatory: (parsed.observatory as Record<string, unknown> | null | undefined) ?? null,
      burstObservatory:
        (parsed.burstObservatory as Record<string, unknown> | null | undefined) ?? null,
      balancer: (parsed.balancer as Record<string, unknown> | null | undefined) ?? null,
    };
    const ok = await onSave(next, initial?.id);
    if (ok) onClose();
  }

  return (
    <Drawer
      title={
        initial
          ? `Редактирование: ${initial.remarks}`
          : mode === 'custom'
            ? 'Новый персональный аутбаунд'
            : 'Новый доп. профиль в каталоге'
      }
      open={open}
      onClose={onClose}
      size="large"
      destroyOnHidden
      footer={
        <Space style={{ justifyContent: 'flex-end', width: '100%' }}>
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
          <Col xs={24} sm={14}>
            <Typography.Text strong>Название в клиенте (remarks)</Typography.Text>
            <Input
              style={{ marginTop: 4 }}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="🇪🇪 Эстония [TCP]"
            />
          </Col>
          <Col xs={24} sm={10}>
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
                    Вставьте готовый JSON-конфиг целиком — чужая маршрутизация и DNS будут очищены,
                    устаревший VLESS vnext автоматически сконвертируется, а аутбаунды и балансер
                    перенесутся ниже.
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
              JSON аутбаундов (outbounds, опционально observatory / burstObservatory / balancer)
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
            minHeight="300px"
            maxHeight="52vh"
            readOnly={saving}
          />
        </div>
      </Space>
    </Drawer>
  );
}
