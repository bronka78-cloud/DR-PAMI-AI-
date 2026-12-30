export type PlanId = 'none' | 'essencial' | 'criador' | 'studio' | 'empresarial';
export type PaidPlanId = Exclude<PlanId, 'none'>;
export type BillingCycle = 'monthly' | 'annual';

export interface SubscriptionPlan {
  id: PaidPlanId;
  name: string;
  audience: string;
  monthlyUsd: number;
  annualMonthlyUsd: number;
  maxDurationSec: number;
  maxResolution: '720p' | '1080p' | '4k';
  scriptsPerMonth: number;
  maxScenesPerProject: number;
  commercialLicense: boolean;
  priorityRender: boolean;
  featured?: boolean;
  highlights: string[];
}

export const OWNER_EMAIL = 'pascoalmarcos78@gmail.com';
export const SITE_DOMAIN = 'drpamiai.com';

export const SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    id: 'essencial',
    name: 'Essencial',
    audience: 'Para criadores independentes',
    monthlyUsd: 19,
    annualMonthlyUsd: 15,
    maxDurationSec: 60,
    maxResolution: '720p',
    scriptsPerMonth: 12,
    maxScenesPerProject: 6,
    commercialLicense: false,
    priorityRender: false,
    highlights: [
      'Direção de cenas realistas até 1 minuto',
      'Resolução HD 720p · 16:9 e 9:16',
      '12 roteiros cinematográficos por mês',
      'Exportação de prompts técnicos para produção',
    ],
  },
  {
    id: 'criador',
    name: 'Criador Pro',
    audience: 'Para canais, marcas e filmes de 3 min',
    monthlyUsd: 49,
    annualMonthlyUsd: 39,
    maxDurationSec: 180,
    maxResolution: '1080p',
    scriptsPerMonth: 40,
    maxScenesPerProject: 18,
    commercialLicense: true,
    priorityRender: false,
    featured: true,
    highlights: [
      'Vídeos realistas completos de até 3 minutos (180s)',
      'Resolução Full HD 1080p sem marca d’água',
      '40 roteiros e continuidade entre cenas por mês',
      'Licença comercial para YouTube e anúncios',
    ],
  },
  {
    id: 'studio',
    name: 'Cinema Studio',
    audience: 'Para produtoras e agências',
    monthlyUsd: 99,
    annualMonthlyUsd: 79,
    maxDurationSec: 300,
    maxResolution: '4k',
    scriptsPerMonth: 120,
    maxScenesPerProject: 24,
    commercialLicense: true,
    priorityRender: true,
    highlights: [
      'Produções realistas de até 5 minutos (300s)',
      'Masterização em 4K Ultra HD',
      '120 roteiros multi-câmera por mês',
      'Fila prioritária e direção sonora avançada',
    ],
  },
  {
    id: 'empresarial',
    name: 'Empresarial',
    audience: 'Para redes de mídia e grandes equipes',
    monthlyUsd: 249,
    annualMonthlyUsd: 199,
    maxDurationSec: 600,
    maxResolution: '4k',
    scriptsPerMonth: 500,
    maxScenesPerProject: 40,
    commercialLicense: true,
    priorityRender: true,
    highlights: [
      'Longas sequências de 10 minutos (600s) ou mais',
      'Qualidade 4K HDR com continuidade dedicada',
      '500 roteiros mensais para até 10 membros',
      'Suporte executivo e faturamento global Visa',
    ],
  },
];

export interface GlobalCurrency {
  code: string;
  symbol: string;
  label: string;
  rateFromUsd: number;
  decimals: number;
}

export const GLOBAL_CURRENCIES: GlobalCurrency[] = [
  { code: 'USD', symbol: '$', label: 'Dólar Americano (Global)', rateFromUsd: 1, decimals: 0 },
  { code: 'EUR', symbol: '€', label: 'Euro (Portugal / Europa)', rateFromUsd: 0.92, decimals: 0 },
  { code: 'BRL', symbol: 'R$', label: 'Real Brasileiro', rateFromUsd: 5.85, decimals: 0 },
  { code: 'GBP', symbol: '£', label: 'Libra Esterlina', rateFromUsd: 0.79, decimals: 0 },
  { code: 'AOA', symbol: 'Kz', label: 'Kwanza Angolano', rateFromUsd: 915, decimals: 0 },
  { code: 'MZN', symbol: 'MT', label: 'Metical Moçambicano', rateFromUsd: 63.9, decimals: 0 },
  { code: 'CAD', symbol: 'C$', label: 'Dólar Canadense', rateFromUsd: 1.43, decimals: 0 },
  { code: 'AUD', symbol: 'A$', label: 'Dólar Australiano', rateFromUsd: 1.59, decimals: 0 },
  { code: 'CHF', symbol: 'CHF ', label: 'Franco Suíço', rateFromUsd: 0.9, decimals: 0 },
  { code: 'JPY', symbol: '¥', label: 'Iene Japonês', rateFromUsd: 156, decimals: 0 },
  { code: 'AED', symbol: 'AED ', label: 'Dirham dos Emirados', rateFromUsd: 3.67, decimals: 0 },
  { code: 'ZAR', symbol: 'R', label: 'Rand Sul-Africano', rateFromUsd: 18.6, decimals: 0 },
];

export const GLOBAL_COUNTRIES: string[] = [
  'Angola',
  'Brasil',
  'Portugal',
  'Moçambique',
  'Cabo Verde',
  'Guiné-Bissau',
  'São Tomé e Príncipe',
  'Timor-Leste',
  'Estados Unidos',
  'Reino Unido',
  'Canadá',
  'França',
  'Alemanha',
  'Espanha',
  'Itália',
  'Suíça',
  'África do Sul',
  'Emirados Árabes Unidos',
  'Japão',
  'Austrália',
  'Outro país (Visa Internacional)',
];

export function getPlanById(planId: PlanId): SubscriptionPlan | undefined {
  return SUBSCRIPTION_PLANS.find((plan) => plan.id === planId);
}

export function getCurrencyByCode(code: string): GlobalCurrency {
  return GLOBAL_CURRENCIES.find((c) => c.code === code) ?? GLOBAL_CURRENCIES[0];
}

export function getPlanAmountUsd(plan: SubscriptionPlan, cycle: BillingCycle): number {
  return cycle === 'annual' ? plan.annualMonthlyUsd * 12 : plan.monthlyUsd;
}

export function getPlanDisplayPrice(
  plan: SubscriptionPlan,
  cycle: BillingCycle,
  currencyCode: string,
): { perMonthFormatted: string; totalFormatted: string; amountUsd: number; amountLocal: number } {
  const currency = getCurrencyByCode(currencyCode);
  const perMonthUsd = cycle === 'annual' ? plan.annualMonthlyUsd : plan.monthlyUsd;
  const totalUsd = getPlanAmountUsd(plan, cycle);
  const perMonthLocal = Math.round(perMonthUsd * currency.rateFromUsd);
  const totalLocal = Math.round(totalUsd * currency.rateFromUsd);

  const fmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: currency.decimals });
  return {
    perMonthFormatted: `${currency.symbol}${fmt.format(perMonthLocal)}`,
    totalFormatted: `${currency.symbol}${fmt.format(totalLocal)}`,
    amountUsd: totalUsd,
    amountLocal: totalLocal,
  };
}

export function formatMoney(amountUsd: number, currencyCode = 'USD'): string {
  const currency = getCurrencyByCode(currencyCode);
  const val = amountUsd * currency.rateFromUsd;
  return `${currency.symbol}${new Intl.NumberFormat('pt-BR', {
    maximumFractionDigits: currency.code === 'USD' || currency.code === 'EUR' ? 2 : 0,
  }).format(val)}`;
}

export function formatTimecode(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
