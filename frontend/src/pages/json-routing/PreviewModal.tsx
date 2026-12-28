import { Alert, Button, Modal, Space, Tag, Typography } from 'antd';
import { CheckCircleOutlined, CloseCircleOutlined, CopyOutlined } from '@ant-design/icons';
import { JsonEditor } from '@/components/form';
import type { ClientPreviewData } from './types';

interface PreviewModalProps {
  open: boolean;
  data: ClientPreviewData | null;
  onClose: () => void;
  onCopy: (text: string) => void;
}

export default function PreviewModal({ open, data, onClose, onCopy }: PreviewModalProps) {
  const allOk = data ? data.results.every((r) => r.ok) : false;

  return (
    <Modal
      title={data ? `Предпросмотр JSON: ${data.email} (${data.count} шт.)` : 'Предпросмотр JSON'}
      open={open}
      onCancel={onClose}
      width={920}
      destroyOnHidden
      footer={
        <Space>
          {data && (
            <Button icon={<CopyOutlined />} onClick={() => onCopy(data.json)}>
              Скопировать JSON
            </Button>
          )}
          <Button type="primary" onClick={onClose}>
            Закрыть
          </Button>
        </Space>
      }
    >
      {data && (
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <Alert
            showIcon
            type={allOk ? 'success' : 'error'}
            title={
              allOk
                ? `Все ${data.count} конфигураций прошли проверку Xray.${data.syntheticBase ? ' (Базовые 3x-UI проверены через заглушку из-за HWID-лимита.)' : ''}`
                : 'Обнаружены ошибки проверки Xray в одной или нескольких конфигурациях.'
            }
          />
          <div className="outbound-pills">
            {data.results.map((r, i) => (
              <Tag
                key={`${r.remarks}-${i}`}
                color={r.ok ? 'success' : 'error'}
                icon={r.ok ? <CheckCircleOutlined /> : <CloseCircleOutlined />}
              >
                {i + 1}. {r.remarks} ({r.outboundsCount} outbounds)
                {r.error ? ` — ${r.error}` : ''}
              </Tag>
            ))}
          </div>
          <div>
            <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 6 }}>
              Итоговый JSON-массив, отдаваемый клиенту:
            </Typography.Text>
            <JsonEditor value={data.json} readOnly minHeight="360px" maxHeight="60vh" />
          </div>
        </Space>
      )}
    </Modal>
  );
}
