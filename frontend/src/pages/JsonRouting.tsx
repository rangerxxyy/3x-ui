import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  ConfigProvider,
  Layout,
  Popconfirm,
  Radio,
  Row,
  Space,
  Spin,
  Typography,
} from 'antd';
import { useTheme } from '@/hooks/useTheme';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import AppSidebar from '@/layouts/AppSidebar';
import { JsonEditor } from '@/components/form';
import { parseJsonObject } from '@/lib/xray/json-error';
import { HttpUtil } from '@/utils';
import './xray/XrayPage.css';

type Model = { revision: string; template: string; backup: string };
const sections = [
  ['', 'Весь JSON'],
  ['routing', 'Маршрутизация'],
  ['dns', 'DNS'],
  ['inbounds', 'Входящие'],
  ['log', 'Журнал'],
  ['policy', 'Политики'],
];
const pretty = (v: unknown) => JSON.stringify(v, null, 2);
export default function JsonRouting() {
  const { isDark, isUltra, antdThemeConfig } = useTheme();
  const { isMobile } = useMediaQuery();
  const [saved, setSaved] = useState<Model>();
  const [section, setSection] = useState('');
  const [full, setFull] = useState('');
  const [raw, setRaw] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'error' | 'success'; text: string }>();
  const started = useRef(false);
  function merged() {
    if (!section) return raw;
    const obj = JSON.parse(full);
    if (!raw.trim()) delete obj[section];
    else obj[section] = JSON.parse(raw);
    return pretty(obj);
  }
  let dirty = false;
  if (saved) {
    try {
      dirty = pretty(JSON.parse(merged())) !== pretty(JSON.parse(saved.template));
    } catch {
      dirty = true;
    }
  }
  const { modalHolder, confirmLeave } = useUnsavedChangesGuard({ dirty });
  function error(text: string) {
    setNotice({ type: 'error', text });
  }
  function reset(m: Model) {
    setSaved(m);
    setSection('');
    setFull(m.template);
    setRaw(m.template);
    setNotice(undefined);
  }
  function getText() {
    let text = '';
    try {
      text = merged();
    } catch {
      error('Исправьте синтаксис выделенного раздела.');
      return;
    }
    const parsed = parseJsonObject(text, 'Ошибка JSON');
    if (!parsed.ok) {
      error(parsed.error);
      return;
    }
    if (Object.keys(parsed.value).some((k) => ['outbounds', 'remarks'].includes(k.toLowerCase()))) {
      error('Удалите outbounds и remarks из шаблона. Их добавляет 3x-UI для каждого подключения.');
      return;
    }
    return text;
  }
  function switchTo(next: string) {
    const text = getText();
    if (!text) return;
    setNotice(undefined);
    setFull(text);
    setSection(next);
    setRaw(next ? (pretty(JSON.parse(text)[next]) ?? '') : text);
  }
  async function act(action: string) {
    const template = action === 'save' || action === 'check' ? getText() : '';
    if (template === undefined) return;
    setBusy(true);
    setNotice(undefined);
    const m = await HttpUtil.post<Model>(
      '/panel/json-routing/profile',
      { action, profile: { revision: saved?.revision, template } },
      { headers: { 'Content-Type': 'application/json' }, silent: true, timeout: 20000 },
    );
    setBusy(false);
    if (!m.success || !m.obj?.template) {
      error(m.msg || 'Не удалось загрузить шаблон. Обновите страницу.');
      return;
    }
    if (action !== 'check') reset(m.obj);
    if (action !== 'read') setNotice({ type: 'success', text: m.msg });
  }
  useEffect(() => {
    if (!started.current) {
      started.current = true;
      void act('read');
    }
  }, []);
  return (
    <ConfigProvider theme={antdThemeConfig}>
      {modalHolder}
      <Layout
        className={['xray-page', isDark ? 'is-dark' : '', isUltra ? 'is-ultra' : ''].join(' ')}
      >
        <AppSidebar confirmLeave={confirmLeave} />
        <Layout className="content-shell">
          <Layout.Content id="content-layout" className="content-area">
            <Spin spinning={busy} delay={200}>
              <Row gutter={[isMobile ? 8 : 16, isMobile ? 8 : 12]}>
                <Col span={24}>
                  <Card hoverable>
                    <Space wrap>
                      <Button type="primary" disabled={!dirty || busy} onClick={() => act('save')}>
                        Проверить и сохранить
                      </Button>
                      <Button disabled={busy || !saved} onClick={() => act('check')}>
                        Проверить в Xray
                      </Button>
                      <Button
                        disabled={busy || !saved}
                        onClick={() => {
                          try {
                            setRaw(pretty(JSON.parse(raw)));
                            setNotice(undefined);
                          } catch {
                            error('Исправьте синтаксис JSON.');
                          }
                        }}
                      >
                        Форматировать
                      </Button>
                      <Button disabled={!dirty || busy} onClick={() => saved && reset(saved)}>
                        Отменить правки
                      </Button>
                      <Popconfirm
                        title="Восстановить предыдущий шаблон для всех клиентов?"
                        onConfirm={() => act('restore')}
                        okText="Восстановить"
                        cancelText="Отмена"
                      >
                        <Button disabled={busy || saved?.backup !== 'yes'}>
                          Предыдущая версия
                        </Button>
                      </Popconfirm>
                      {dirty && <Typography.Text type="warning">Не сохранено</Typography.Text>}
                    </Space>
                  </Card>
                </Col>
                {notice && (
                  <Col span={24}>
                    <Alert showIcon type={notice.type} title={notice.text} />
                  </Col>
                )}
                <Col span={24}>
                  <Card hoverable>
                    <div className="advanced-meta">
                      <h4>Общий шаблон JSON</h4>
                      <p>
                        Применяется ко всем подключениям при обновлении подписки. 3x-UI подставляет
                        индивидуальные outbounds и remarks. Base64 не меняется.
                      </p>
                    </div>
                    {saved ? (
                      <>
                        <Radio.Group
                          disabled={busy}
                          buttonStyle="solid"
                          value={section}
                          size={isMobile ? 'small' : 'middle'}
                          style={{ margin: '12px 0' }}
                          onChange={(e) => switchTo(e.target.value)}
                        >
                          {sections.map(([key, label]) => (
                            <Radio.Button value={key} key={key}>
                              {label}
                            </Radio.Button>
                          ))}
                        </Radio.Group>
                        <JsonEditor
                          key={section}
                          value={raw}
                          onChange={(v) => {
                            setRaw(v);
                            setNotice(undefined);
                          }}
                          minHeight="420px"
                          maxHeight="70vh"
                          readOnly={busy}
                        />
                      </>
                    ) : (
                      !busy && <Button onClick={() => act('read')}>Загрузить шаблон</Button>
                    )}
                  </Card>
                </Col>
              </Row>
            </Spin>
          </Layout.Content>
        </Layout>
      </Layout>
    </ConfigProvider>
  );
}
