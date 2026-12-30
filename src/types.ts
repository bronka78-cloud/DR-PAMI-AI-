import type { BillingCycle, PaidPlanId, PlanId } from './lib/plans';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  planId: PlanId;
  planStatus: 'inactive' | 'active' | 'cancelled';
  billingCycle: BillingCycle;
  country: string;
  currency: string;
  scriptsRemaining: number;
  maxDurationSec: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProjectScene {
  id?: string;
  ownerId: string;
  orderIndex: number;
  title: string;
  durationSec: number;
  timecodeStart: string;
  timecodeEnd: string;
  camera: string;
  lighting: string;
  visualPrompt: string;
  audioDesign: string;
  continuityAnchor: string;
  createdAt?: unknown;
  localVideoUrl?: string;
}

export interface VideoProject {
  id: string;
  ownerId: string;
  title: string;
  prompt: string;
  targetDurationSec: number;
  aspectRatio: '16:9' | '9:16';
  resolution: '720p' | '1080p' | '4k';
  visualStyle: string;
  directorSummary: string;
  sceneCount: number;
  status: 'scripted' | 'rendering_pending_key' | 'completed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentRecord {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  planId: PaidPlanId;
  billingCycle: BillingCycle;
  amountUsd: number;
  amountLocal: number;
  currency: string;
  country: string;
  cardBrand: 'Visa';
  cardLast4: string;
  paymentStatus: 'confirmed' | 'awaiting_gateway_key' | 'refunded';
  createdAt?: { seconds?: number; toDate?: () => Date } | null;
}

export interface OwnerSettings {
  ownerId: string;
  beneficiaryName: string;
  bankName: string;
  ibanOrAccount: string;
  swiftBic: string;
  payoutCountry: string;
  payoutCurrency: string;
  customDomain: string;
  updatedAt?: unknown;
}

export interface ServerConfigStatus {
  domain: string;
  publicBaseUrl?: string;
  ownerEmail: string;
  aiDirectorReady: boolean;
  stripeGatewayReady: boolean;
  stripeMode?: 'live' | 'test' | 'unconfigured';
  liveVideoRenderEnabled: boolean;
  renderRequirement: string;
}
