export type TemplateModel = {
  revision: string;
  template: string;
  backup: string;
};

export type BaseInbound = {
  id: number;
  tag: string;
  remark: string;
  protocol: string;
  port: number;
  enable: boolean;
};

export type AutoMember = {
  match: string;
  tag: string;
  cost: number;
};

export type AutoBalancerSpec = {
  id: string;
  enabled: boolean;
  remarks: string;
  serverDescription?: string;
  members: AutoMember[];
  fallbackTag: string;
  probeURL: string;
  probeInterval: string;
  maxRTT: string;
};

export type ExtraProfile = {
  id: string;
  enabled: boolean;
  defaultForNew?: boolean;
  remarks: string;
  serverDescription?: string;
  position?: string;
  outbounds: Record<string, unknown>[];
  observatory?: Record<string, unknown> | null;
  burstObservatory?: Record<string, unknown> | null;
  balancer?: Record<string, unknown> | null;
};

export type ClientOverride = {
  disabledBase: string[];
  includeAuto: boolean;
  enabledExtras: string[];
  order: string[];
  customOutbounds: ExtraProfile[];
  itemDescriptions?: Record<string, string>;
  itemOverrides?: Record<string, Record<string, unknown>>;
};

export type EffectiveItem = {
  key: string;
  type: 'auto' | 'base' | 'extra' | 'custom';
  id?: string;
  remarks: string;
  protocol: string;
  enabled: boolean;
};

export type JsonClientSummary = {
  id: number;
  email: string;
  subId: string;
  enable: boolean;
  limitHwid: number;
  groupName: string;
  comment: string;
  customized: boolean;
  config: ClientOverride | null;
  effectiveItems: EffectiveItem[];
  customCount: number;
};

export type SubJsonState = {
  version: number;
  baseDescriptions?: Record<string, string>;
  autoBalancer: AutoBalancerSpec;
  extras: ExtraProfile[];
  clients: Record<string, ClientOverride>;
};

export type DashboardData = {
  subJsonURI: string;
  baseInbounds: BaseInbound[];
  clients: JsonClientSummary[];
  state: SubJsonState;
  stateRevision: string;
  stateBackup: string;
  templateModel?: TemplateModel | null;
};

export type ClientPreviewResult = {
  key?: string;
  remarks: string;
  serverDescription?: string;
  outboundsCount: number;
  hasBalancer: boolean;
  hasOverride?: boolean;
  ok: boolean;
  error: string;
};

export type ClientPreviewItem = {
  key: string;
  remarks: string;
  serverDescription?: string;
  hasOverride?: boolean;
  ok: boolean;
  error: string;
  config: Record<string, unknown>;
};

export type ClientPreviewData = {
  email: string;
  subId: string;
  syntheticBase: boolean;
  count: number;
  results: ClientPreviewResult[];
  items?: ClientPreviewItem[];
  json: string;
};

export type ExtractedProfile = {
  remarks: string;
  serverDescription?: string;
  outbounds: Record<string, unknown>[];
  observatory?: Record<string, unknown> | null;
  burstObservatory?: Record<string, unknown> | null;
  balancer?: Record<string, unknown> | null;
};
