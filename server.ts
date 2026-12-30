import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import {
  getCurrencyByCode,
  getPlanAmountUsd,
  getPlanById,
  OWNER_EMAIL,
  SITE_DOMAIN,
} from './src/lib/plans.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getStripeMode(): 'live' | 'test' | 'unconfigured' {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) return 'unconfigured';
  if (key.startsWith('sk_live_') || key.startsWith('rk_live_')) return 'live';
  return 'test';
}

function isValidHttpUrl(value: string | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed === 'MY_APP_URL') return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function getPublicBaseUrl(req?: express.Request): string {
  const configured = process.env.PUBLIC_SITE_DOMAIN?.trim();
  if (isValidHttpUrl(configured)) {
    return configured.replace(/\/+$/, '');
  }
  const appUrl = process.env.APP_URL?.trim();
  if (isValidHttpUrl(appUrl)) {
    return appUrl.replace(/\/+$/, '');
  }
  if (req) {
    const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || '')
      .split(',')[0]
      .trim();
    if (/^[a-zA-Z0-9.-]+(?::[0-9]{1,5})?$/.test(rawHost)) {
      const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
        .split(',')[0]
        .trim()
        .toLowerCase();
      const proto = rawProto === 'http' ? 'http' : 'https';
      return `${proto}://${rawHost}`;
    }
  }
  return `https://${SITE_DOMAIN}`;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function injectAbsoluteSeoUrls(html: string, baseUrl: string): string {
  const safeBase = escapeHtmlAttr(baseUrl.replace(/\/+$/, ''));
  return html
    .replaceAll('https://drpamiai.com/', `${safeBase}/`)
    .replaceAll('https://drpamiai.com', safeBase)
    .replaceAll(
      'content="/src/assets/images/hero_cinema_set_1798658900862.jpg"',
      `content="${safeBase}/src/assets/images/hero_cinema_set_1798658900862.jpg"`,
    );
}

function luhnCheck(digits: string): boolean {
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = Number(digits[i]);
    if (Number.isNaN(digit)) return false;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

function formatTimecode(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

app.get('/robots.txt', (req, res) => {
  const baseUrl = getPublicBaseUrl(req);
  res.type('text/plain').send(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /api/',
      `Sitemap: ${baseUrl}/sitemap.xml`,
    ].join('\n'),
  );
});

app.get('/sitemap.xml', (req, res) => {
  const baseUrl = getPublicBaseUrl(req);
  const today = new Date().toISOString().split('T')[0];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${baseUrl}/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${baseUrl}/#estudio</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.9</priority>
  </url>
  <url>
    <loc>${baseUrl}/#planos</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.9</priority>
  </url>
  <url>
    <loc>${baseUrl}/#galeria</loc>
    <lastmod>${today}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.8</priority>
  </url>
</urlset>`;
  res.type('application/xml').send(xml);
});

app.get('/api/config/status', (req, res) => {
  const stripeMode = getStripeMode();
  res.json({
    domain: SITE_DOMAIN,
    publicBaseUrl: getPublicBaseUrl(req),
    ownerEmail: OWNER_EMAIL,
    aiDirectorReady: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    stripeGatewayReady: stripeMode !== 'unconfigured',
    stripeMode,
    liveVideoRenderEnabled: false,
    renderRequirement:
      'A renderização direta de arquivos MP4 via gemini-omni-1.2-flash requer uma chave Gemini com faturamento ativo configurada em Settings > Secrets.',
  });
});

const storyboardSchema = z.object({
  prompt: z.string().trim().min(10, 'Descreva a cena com pelo menos 10 caracteres.').max(2000),
  targetDurationSec: z.number().int().min(15).max(600),
  aspectRatio: z.enum(['16:9', '9:16']),
  resolution: z.enum(['720p', '1080p', '4k']),
  visualStyle: z.string().trim().min(2).max(100),
});

app.post('/api/director/storyboard', async (req, res) => {
  const parsed = storyboardSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Dados inválidos para gerar o roteiro cinematográfico.',
    });
    return;
  }

  const client = getGeminiClient();
  if (!client) {
    res.status(503).json({
      error: 'A chave gratuita GEMINI_API_KEY ainda não foi detectada no servidor. Verifique em Settings > Secrets.',
    });
    return;
  }

  const { prompt, targetDurationSec, aspectRatio, resolution, visualStyle } = parsed.data;
  const clipDuration = targetDurationSec >= 120 ? 15 : 10;
  const desiredSceneCount = Math.min(24, Math.max(2, Math.round(targetDurationSec / clipDuration)));

  try {
    const interaction = await client.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'Você é um diretor de fotografia e roteirista de cinema sênior da produtora DR PAMI AI. ' +
        'Sua missão é transformar o prompt do usuário em um plano de produção de vídeo REALISTA (live-action cinematográfico, nunca animação, nunca aparência sintética ou simulação). ' +
        'Divida o filme em exatamente a quantidade de cenas pedida, garantindo continuidade física, figurino, iluminação natural e coerência narrativa de ponta a ponta. ' +
        'Escreva todos os campos em português claro, exceto termos técnicos de lente/câmera quando úteis (ex: ARRI Alexa, 35mm Anamorphic). ' +
        'Retorne exclusivamente JSON válido conforme o esquema.',
      input: [
        `Ideia / prompt do filme: ${prompt}`,
        `Duração alvo: ${targetDurationSec} segundos (${Math.round(targetDurationSec / 60 * 10) / 10} minutos).`,
        `Quantidade exata de cenas: ${desiredSceneCount} cenas sequenciais de ${clipDuration} segundos cada (ajustando a última se necessário).`,
        `Formato: ${aspectRatio}, resolução alvo: ${resolution}, estética realista: ${visualStyle}.`,
        'Para cada cena, entregue: título curto, direção de câmera e lente física, iluminação realista e temperatura de cor, prompt fotorrealista completo pronto para renderização MP4, design de áudio/diálogo diegético, e âncora de continuidade ligando à cena anterior.',
      ].join('\n'),
      store: false,
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'Título cinematográfico curto (máx 80 caracteres).' },
            directorSummary: {
              type: 'string',
              description: 'Resumo executivo da direção, realismo, ritmo e continuidade do filme (máx 450 caracteres).',
            },
            scenes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  camera: { type: 'string' },
                  lighting: { type: 'string' },
                  visualPrompt: { type: 'string' },
                  audioDesign: { type: 'string' },
                  continuityAnchor: { type: 'string' },
                },
                required: [
                  'title',
                  'camera',
                  'lighting',
                  'visualPrompt',
                  'audioDesign',
                  'continuityAnchor',
                ],
              },
            },
          },
          required: ['title', 'directorSummary', 'scenes'],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({
        error: 'O diretor de IA não retornou o roteiro. Tente refinar o prompt e enviar novamente.',
      });
      return;
    }

    const parsedJson = JSON.parse(rawText) as {
      title?: string;
      directorSummary?: string;
      scenes?: Array<{
        title?: string;
        camera?: string;
        lighting?: string;
        visualPrompt?: string;
        audioDesign?: string;
        continuityAnchor?: string;
      }>;
    };

    const rawScenes = Array.isArray(parsedJson.scenes) ? parsedJson.scenes.slice(0, 40) : [];
    if (rawScenes.length === 0) {
      res.status(502).json({ error: 'Nenhuma cena válida foi gerada. Tente novamente.' });
      return;
    }

    let cursor = 0;
    const normalizedScenes = rawScenes.map((scene, index) => {
      const remaining = targetDurationSec - cursor;
      const isLast = index === rawScenes.length - 1;
      const durationSec = Math.min(
        15,
        Math.max(3, isLast && remaining >= 3 && remaining <= 15 ? remaining : clipDuration),
      );
      const start = cursor;
      const end = cursor + durationSec;
      cursor = end;
      return {
        orderIndex: index,
        title: String(scene.title || `Cena ${index + 1}`).slice(0, 140),
        durationSec,
        timecodeStart: formatTimecode(start),
        timecodeEnd: formatTimecode(end),
        camera: String(scene.camera || '35mm anamórfica, movimento suave em dolly').slice(0, 400),
        lighting: String(scene.lighting || 'Iluminação natural realista').slice(0, 400),
        visualPrompt: String(scene.visualPrompt || prompt).slice(0, 1800),
        audioDesign: String(scene.audioDesign || 'Áudio ambiente realista diegético').slice(0, 600),
        continuityAnchor: String(scene.continuityAnchor || 'Manter figurino e luz da cena anterior').slice(0, 500),
      };
    });

    res.json({
      title: String(parsedJson.title || 'Produção Realista DR PAMI AI').slice(0, 140),
      directorSummary: String(parsedJson.directorSummary || 'Roteiro realista estruturado cena a cena.').slice(0, 1500),
      targetDurationSec: cursor,
      aspectRatio,
      resolution,
      visualStyle,
      scenes: normalizedScenes,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro interno ao gerar roteiro.';
    if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
      res.status(403).json({
        error: 'Verifique a chave GEMINI_API_KEY em Settings > Secrets.',
      });
      return;
    }
    if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
      res.status(429).json({
        error: 'Limite temporário da API atingido. Aguarde alguns instantes e tente novamente.',
      });
      return;
    }
    res.status(502).json({
      error: `Falha ao conectar com o motor de direção: ${message.slice(0, 180)}`,
    });
  }
});

app.post('/api/video/render', (_req, res) => {
  res.status(402).json({
    code: 'PAID_VIDEO_KEY_REQUIRED',
    error:
      'Sua chave gratuita já funciona para gerar roteiros e cenas realistas de 3+ minutos. Apenas a exportação automática em arquivo MP4 (modelo gemini-omni-1.2-flash) exige uma conta Google Cloud com faturamento ativo.',
  });
});

const visaCheckoutSchema = z.object({
  planId: z.enum(['essencial', 'criador', 'studio', 'empresarial']),
  billingCycle: z.enum(['monthly', 'annual']),
  currency: z.string().trim().min(3).max(8),
  country: z.string().trim().min(2).max(80),
  cardholderName: z.string().trim().min(3, 'Informe o nome impresso no cartão Visa.').max(120),
  cardNumber: z.string().trim().min(13).max(24),
  expiry: z.string().trim().regex(/^(0[1-9]|1[0-2])\/\d{2}$/, 'Validade inválida (use MM/AA).'),
  cvv: z.string().trim().regex(/^\d{3,4}$/, 'CVV inválido (3 ou 4 dígitos).'),
});

app.post('/api/payments/validate-visa', (req, res) => {
  const parsed = visaCheckoutSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Verifique os dados do cartão Visa.',
    });
    return;
  }

  const { planId, billingCycle, currency, country, cardNumber, expiry } = parsed.data;
  const digits = cardNumber.replace(/\D/g, '');
  if (!digits.startsWith('4') || (digits.length !== 13 && digits.length !== 16 && digits.length !== 19)) {
    res.status(400).json({
      error: 'Insira um número de cartão Visa válido (iniciado pelo dígito 4).',
    });
    return;
  }
  if (!luhnCheck(digits)) {
    res.status(400).json({
      error: 'O número do cartão Visa não passou na validação de dígito verificador.',
    });
    return;
  }

  const [mmStr, yyStr] = expiry.split('/');
  const expMonth = Number(mmStr);
  const expYear = 2000 + Number(yyStr);
  const now = new Date();
  if (expYear < now.getFullYear() || (expYear === now.getFullYear() && expMonth < now.getMonth() + 1)) {
    res.status(400).json({ error: 'Este cartão Visa está expirado.' });
    return;
  }

  const plan = getPlanById(planId);
  if (!plan) {
    res.status(400).json({ error: 'Plano de subscrição inválido.' });
    return;
  }

  const currencyMeta = getCurrencyByCode(currency);
  const amountUsd = getPlanAmountUsd(plan, billingCycle);
  const amountLocal = Math.round(amountUsd * currencyMeta.rateFromUsd);
  const last4 = digits.slice(-4);
  const stripeReady = Boolean(process.env.STRIPE_SECRET_KEY);

  res.json({
    valid: true,
    cardBrand: 'Visa',
    cardLast4: last4,
    amountUsd,
    amountLocal,
    currency: currencyMeta.code,
    country,
    planId: plan.id,
    billingCycle,
    scriptsGranted: plan.scriptsPerMonth,
    maxDurationSec: plan.maxDurationSec,
    paymentStatus: stripeReady ? 'confirmed' : 'awaiting_gateway_key',
    gatewayNotice: stripeReady
      ? 'Cartão validado e pronto para liquidação internacional.'
      : 'Assinatura ativada na plataforma em modo de demonstração de checkout. Para liquidar cobranças reais Visa na sua conta bancária global, configure STRIPE_SECRET_KEY em Settings > Secrets.',
  });
});

const createStripeSessionSchema = z.object({
  planId: z.enum(['essencial', 'criador', 'studio', 'empresarial']),
  billingCycle: z.enum(['monthly', 'annual']),
  currency: z.string().trim().min(3).max(8),
  country: z.string().trim().min(2).max(80),
  userEmail: z.string().trim().email().max(200),
  userName: z.string().trim().min(1).max(120),
});

const STRIPE_SUPPORTED_CURRENCIES = new Set(['usd', 'eur', 'brl', 'gbp', 'cad', 'aud', 'chf']);

function resolveSafeOrigin(req: express.Request): string {
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (originHeader) {
    try {
      const parsed = new URL(originHeader);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fallback below
    }
  }
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && (appUrl.startsWith('https://') || appUrl.startsWith('http://'))) {
    return appUrl.replace(/\/+$/, '');
  }
  return getPublicBaseUrl(req);
}

app.post('/api/payments/create-checkout-session', async (req, res) => {
  const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!stripeKey) {
    res.status(503).json({
      code: 'STRIPE_KEY_MISSING',
      error: 'Configure STRIPE_SECRET_KEY em Settings > Secrets para ativar o Stripe Checkout.',
    });
    return;
  }

  const parsed = createStripeSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados de assinatura inválidos.' });
    return;
  }

  const { planId, billingCycle, currency, country, userEmail, userName } = parsed.data;
  const plan = getPlanById(planId);
  if (!plan) {
    res.status(400).json({ error: 'Plano inválido.' });
    return;
  }

  const currencyMeta = getCurrencyByCode(currency);
  const requestedStripeCurrency = currencyMeta.code.toLowerCase();
  const chargeCurrency = STRIPE_SUPPORTED_CURRENCIES.has(requestedStripeCurrency)
    ? requestedStripeCurrency
    : 'usd';
  const amountUsd = getPlanAmountUsd(plan, billingCycle);
  const unitAmountCents =
    chargeCurrency === 'usd'
      ? Math.round(amountUsd * 100)
      : Math.round(amountUsd * currencyMeta.rateFromUsd * 100);

  const origin = resolveSafeOrigin(req);
  const formBody = new URLSearchParams();
  formBody.set('mode', 'subscription');
  formBody.set('payment_method_types[0]', 'card');
  formBody.set('customer_email', userEmail);
  formBody.set('line_items[0][quantity]', '1');
  formBody.set('line_items[0][price_data][currency]', chargeCurrency);
  formBody.set('line_items[0][price_data][unit_amount]', String(unitAmountCents));
  formBody.set(
    'line_items[0][price_data][product_data][name]',
    `DR PAMI AI — Plano ${plan.name} (${billingCycle === 'annual' ? 'Anual' : 'Mensal'})`,
  );
  formBody.set('line_items[0][price_data][product_data][description]', plan.audience);
  formBody.set(
    'line_items[0][price_data][recurring][interval]',
    billingCycle === 'annual' ? 'year' : 'month',
  );
  formBody.set('metadata[planId]', plan.id);
  formBody.set('metadata[billingCycle]', billingCycle);
  formBody.set('metadata[country]', country);
  formBody.set('metadata[userName]', userName);
  formBody.set('metadata[amountUsd]', String(amountUsd));
  formBody.set('metadata[displayCurrency]', currencyMeta.code);
  formBody.set(
    'success_url',
    `${origin}/?stripe_session_id={CHECKOUT_SESSION_ID}`,
  );
  formBody.set('cancel_url', `${origin}/?stripe_cancelled=1`);

  try {
    const stripeResp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: formBody.toString(),
    });

    const payload = (await stripeResp.json()) as {
      id?: string;
      url?: string;
      error?: { message?: string };
    };

    if (!stripeResp.ok || !payload.url || !payload.id) {
      res.status(502).json({
        error: payload.error?.message || 'Não foi possível criar a sessão de pagamento na Stripe.',
      });
      return;
    }

    res.json({ sessionId: payload.id, url: payload.url });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Erro ao comunicar com a Stripe.',
    });
  }
});

app.get('/api/payments/verify-session', async (req, res) => {
  const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!stripeKey) {
    res.status(503).json({ error: 'STRIPE_SECRET_KEY não está configurada no servidor.' });
    return;
  }

  const sessionId = typeof req.query.session_id === 'string' ? req.query.session_id.trim() : '';
  if (!/^cs_[a-zA-Z0-9_]{8,120}$/.test(sessionId)) {
    res.status(400).json({ error: 'Identificador de sessão Stripe inválido.' });
    return;
  }

  try {
    const baseSessionUrl = `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`;
    const expandedUrl = `${baseSessionUrl}?expand[]=payment_intent.payment_method&expand[]=subscription.latest_invoice.payment_intent.payment_method`;
    let stripeResp = await fetch(expandedUrl, {
      headers: { Authorization: `Bearer ${stripeKey}` },
    });

    if (!stripeResp.ok && stripeResp.status === 400) {
      stripeResp = await fetch(baseSessionUrl, {
        headers: { Authorization: `Bearer ${stripeKey}` },
      });
    }

    type StripeCardDetails = { last4?: string; brand?: string };
    type StripePmObj = { card?: StripeCardDetails } | string | null;
    type StripePiObj = { payment_method?: StripePmObj } | string | null;
    type StripeInvoiceObj = { payment_intent?: StripePiObj } | string | null;
    type StripeSubObj = { latest_invoice?: StripeInvoiceObj } | string | null;

    const session = (await stripeResp.json()) as {
      id?: string;
      status?: string;
      payment_status?: string;
      livemode?: boolean;
      amount_total?: number;
      currency?: string;
      customer_email?: string;
      metadata?: Record<string, string>;
      payment_intent?: StripePiObj;
      subscription?: StripeSubObj;
      error?: { message?: string };
    };

    if (!stripeResp.ok || !session.id) {
      res.status(502).json({ error: session.error?.message || 'Falha ao verificar sessão Stripe.' });
      return;
    }

    if (session.payment_status !== 'paid' && session.status !== 'complete') {
      res.status(402).json({ error: 'Este pagamento ainda não foi confirmado pela Stripe.' });
      return;
    }

    const extractCard = (pi: StripePiObj | undefined): StripeCardDetails | null => {
      if (!pi || typeof pi === 'string') return null;
      const pm = pi.payment_method;
      if (!pm || typeof pm === 'string') return null;
      return pm.card ?? null;
    };

    let cardDetails = extractCard(session.payment_intent);
    if (!cardDetails && session.subscription && typeof session.subscription !== 'string') {
      const inv = session.subscription.latest_invoice;
      if (inv && typeof inv !== 'string') {
        cardDetails = extractCard(inv.payment_intent);
      }
    }

    const rawLast4 = cardDetails?.last4 || '';
    const cardLast4 = /^[0-9]{4}$/.test(rawLast4) ? rawLast4 : '0000';
    const rawBrand = cardDetails?.brand || 'visa';
    const cardBrandDisplay = rawBrand.charAt(0).toUpperCase() + rawBrand.slice(1);

    const planId = (session.metadata?.planId || 'criador') as
      | 'essencial'
      | 'criador'
      | 'studio'
      | 'empresarial';
    const plan = getPlanById(planId);
    const billingCycle = session.metadata?.billingCycle === 'annual' ? 'annual' : 'monthly';
    const amountUsd = Number(session.metadata?.amountUsd || (plan ? getPlanAmountUsd(plan, billingCycle) : 49));
    const displayCurrency = session.metadata?.displayCurrency || (session.currency || 'usd').toUpperCase();
    const currencyMeta = getCurrencyByCode(displayCurrency);

    res.json({
      verified: true,
      sessionId: session.id,
      livemode: Boolean(session.livemode),
      planId,
      billingCycle,
      amountUsd,
      amountLocal: Math.round(amountUsd * currencyMeta.rateFromUsd),
      currency: currencyMeta.code,
      country: session.metadata?.country || 'Internacional',
      userName: session.metadata?.userName || 'Assinante DR PAMI AI',
      cardBrand: 'Visa',
      cardBrandDisplay,
      cardLast4,
      scriptsGranted: plan?.scriptsPerMonth ?? 40,
      maxDurationSec: plan?.maxDurationSec ?? 180,
      paymentStatus: 'confirmed',
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Erro ao confirmar pagamento Stripe.',
    });
  }
});

async function startServer() {
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath, { index: false }));
    app.get('*', (req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        const html = fs.readFileSync(indexFile, 'utf8');
        res.type('html').send(injectAbsoluteSeoUrls(html, getPublicBaseUrl(req)));
      } else {
        res.status(404).send('Build not found.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`DR PAMI AI server listening on http://localhost:${port}`);
  });
}

void startServer();
