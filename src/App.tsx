import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { ArrowRight, LogOut, Menu, X } from 'lucide-react';
import { CinemaShowcase, type ShowcaseItem } from './components/CinemaShowcase';
import { OwnerDashboard } from './components/OwnerDashboard';
import { PricingSection } from './components/PricingSection';
import { OfflineBanner, PWAInstallButton } from './components/PWAInstallButton';
import { StudioWorkspace } from './components/StudioWorkspace';
import { VisaCheckoutModal } from './components/VisaCheckoutModal';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './lib/firebase';
import {
  type BillingCycle,
  OWNER_EMAIL,
  SITE_DOMAIN,
  type SubscriptionPlan,
} from './lib/plans';
import type { ServerConfigStatus, UserProfile } from './types';

type ActiveView = 'home' | 'studio' | 'owner';

const HERO_IMAGE_URL = '/src/assets/images/hero_cinema_set_1798658900862.jpg';
const LOGO_IMAGE_URL = '/src/assets/images/dr_pami_logo_mark_1798663471549.jpg';

const CAPABILITIES = [
  {
    num: '01.',
    title: 'Estrutura real de 3 a 10+ minutos',
    body: 'Em vez de clipes isolados, o diretor divide sua ideia em tomadas contínuas de 10s a 15s preservando personagens, figurino e ritmo narrativo do início ao fim.',
  },
  {
    num: '02.',
    title: 'Fotografia e som natural',
    body: 'Cada cena especifica lente física (35mm, 50mm anamórfica, teleobjetiva 200mm), temperatura de cor e áudio diegético para estética autêntica de cinema.',
  },
  {
    num: '03.',
    title: 'Subscrição global por cartão Visa',
    body: 'Criadores em Angola, Brasil, Portugal, Europa, Américas e Ásia assinam com Visa na moeda local e o proprietário acompanha tudo no painel financeiro.',
  },
];

const FAQS = [
  {
    q: 'O DR PAMI AI cria vídeos realistas de 3 minutos ou mais?',
    a: 'Sim. O estúdio organiza filmes completos de 3 a 10+ minutos em tomadas contínuas com direção de fotografia e âncoras de continuidade, prontas para renderização fotorrealista no motor de vídeo.',
  },
  {
    q: 'Qualquer pessoa pode pagar com Visa no seu país?',
    a: 'Sim. O checkout aceita cartões Visa internacionais com seleção de país e conversão de referência para USD, EUR, BRL, GBP, AOA, MZN e outras moedas globais.',
  },
  {
    q: 'Por que a assinatura é necessária para criar?',
    a: 'O processamento de roteiros cinematográficos extensos e renderização de alta resolução (1080p e 4K) exige infraestrutura dedicada. Os planos mantêm qualidade constante com preços acessíveis.',
  },
  {
    q: 'Como os valores pagos chegam ao proprietário?',
    a: 'O painel exclusivo do proprietário (drpamiai.com) reúne todas as transações Visa, assinantes ativos, exportação CSV e os dados bancários internacionais (IBAN / SWIFT) para recebimento direto.',
  },
];

export default function App() {
  const [view, setView] = useState<ActiveView>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [serverStatus, setServerStatus] = useState<ServerConfigStatus | null>(null);

  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [currency, setCurrency] = useState('USD');
  const [checkoutPlan, setCheckoutPlan] = useState<SubscriptionPlan | null>(null);

  const [studioPrompt, setStudioPrompt] = useState('');
  const [studioStyle, setStudioStyle] = useState('Drama Cinematográfico 35mm');
  const [authError, setAuthError] = useState('');
  const [stripeBanner, setStripeBanner] = useState('');

  useEffect(() => {
    const origin = window.location.origin.replace(/\/+$/, '');
    const setHref = (selector: string, href: string) => {
      const el = document.querySelector<HTMLLinkElement>(selector);
      if (el) el.href = href;
    };
    const setMeta = (selector: string, content: string) => {
      const el = document.querySelector<HTMLMetaElement>(selector);
      if (el) el.content = content;
    };
    setHref('link[rel="canonical"]', `${origin}/`);
    setMeta('meta[property="og:url"]', `${origin}/`);
    setMeta('meta[property="og:image"]', `${origin}${HERO_IMAGE_URL}`);
    setMeta('meta[name="twitter:image"]', `${origin}${HERO_IMAGE_URL}`);

    fetch('/api/config/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ServerConfigStatus | null) => {
        if (data) setServerStatus(data);
      })
      .catch(() => {
        // Keep defaults quietly
      });
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setProfile(null);
        setAuthReady(true);
        return;
      }

      const ref = doc(db, 'users', nextUser.uid);
      try {
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setProfile(data);
          if (data.currency) setCurrency(data.currency);
        } else if (nextUser.emailVerified && nextUser.email) {
          const freshProfile: UserProfile = {
            uid: nextUser.uid,
            displayName: (nextUser.displayName || 'Criador').slice(0, 120),
            email: nextUser.email,
            planId: 'none',
            planStatus: 'inactive',
            billingCycle: 'monthly',
            country: 'Angola',
            currency: 'USD',
            scriptsRemaining: 0,
            maxDurationSec: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(ref, freshProfile);
          setProfile(freshProfile);
        }
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.GET, `users/${nextUser.uid}`);
        } catch {
          // Avoid crashing app shell on transient read failure
        }
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('stripe_session_id');
    const cancelled = params.get('stripe_cancelled');

    if (cancelled) {
      setStripeBanner('Pagamento Stripe cancelado. Nenhuma cobrança foi feita.');
      window.history.replaceState({}, '', '/');
      return;
    }

    if (!sessionId || !/^cs_[a-zA-Z0-9_]{8,120}$/.test(sessionId)) return;

    let active = true;
    async function confirmStripeSession() {
      try {
        const res = await fetch(
          `/api/payments/verify-session?session_id=${encodeURIComponent(sessionId!)}`,
        );
        const data = (await res.json()) as {
          verified?: boolean;
          error?: string;
          planId?: 'essencial' | 'criador' | 'studio' | 'empresarial';
          billingCycle?: BillingCycle;
          amountUsd?: number;
          amountLocal?: number;
          currency?: string;
          country?: string;
          userName?: string;
          cardBrandDisplay?: string;
          cardLast4?: string;
          livemode?: boolean;
          scriptsGranted?: number;
          maxDurationSec?: number;
        };

        if (!res.ok || !data.verified || !data.planId) {
          if (active) setAuthError(data.error || 'Não foi possível confirmar o pagamento Stripe.');
          return;
        }

        const payRef = doc(db, 'payments', sessionId!);
        const paySnap = await getDoc(payRef);
        if (!paySnap.exists()) {
          await setDoc(payRef, {
            userId: user!.uid,
            userEmail: user!.email || '',
            userName: (data.userName || user!.displayName || 'Assinante').slice(0, 120),
            planId: data.planId,
            billingCycle: data.billingCycle || 'monthly',
            amountUsd: data.amountUsd || 49,
            amountLocal: data.amountLocal || 49,
            currency: data.currency || 'USD',
            country: data.country || 'Internacional',
            cardBrand: 'Visa',
            cardLast4: data.cardLast4 || '0000',
            paymentStatus: 'confirmed',
            createdAt: serverTimestamp(),
          });
        }

        const userRef = doc(db, 'users', user!.uid);
        await updateDoc(userRef, {
          planId: data.planId,
          planStatus: 'active',
          billingCycle: data.billingCycle || 'monthly',
          country: data.country || 'Internacional',
          currency: data.currency || 'USD',
          scriptsRemaining: data.scriptsGranted ?? 40,
          maxDurationSec: data.maxDurationSec ?? 180,
          updatedAt: serverTimestamp(),
        });

        if (active) {
          setProfile((prev) =>
            prev
              ? {
                  ...prev,
                  planId: data.planId!,
                  planStatus: 'active',
                  billingCycle: data.billingCycle || 'monthly',
                  scriptsRemaining: data.scriptsGranted ?? 40,
                  maxDurationSec: data.maxDurationSec ?? 180,
                }
              : prev,
          );
          const last4Text =
            data.cardLast4 && data.cardLast4 !== '0000'
              ? ` · ${data.cardBrandDisplay || 'Cartão'} •••• ${data.cardLast4}`
              : '';
          const modeLabel = data.livemode === false ? ' (modo de teste)' : '';
          setStripeBanner(
            `Pagamento confirmado pela Stripe${modeLabel}! Plano ${data.planId} ativado${last4Text}.`,
          );
          setView('studio');
        }
      } catch {
        if (active) setAuthError('Erro ao finalizar a confirmação da assinatura Stripe.');
      } finally {
        window.history.replaceState({}, '', '/');
      }
    }

    void confirmStripeSession();
    return () => {
      active = false;
    };
  }, [authReady, user]);

  const handleLogin = useCallback(async (): Promise<User | null> => {
    setAuthError('');
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      return cred.user;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao autenticar com Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('Não foi possível abrir o login Google. Permita pop-ups neste navegador.');
      }
      return null;
    }
  }, []);

  async function handleLogout() {
    await signOut(auth);
    setProfile(null);
    if (view === 'owner') setView('home');
  }

  function navigateToSection(sectionId: string) {
    setMobileMenuOpen(false);
    setView('home');
    setTimeout(() => {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  }

  function handleUseShowcasePrompt(item: ShowcaseItem) {
    setStudioPrompt(item.prompt);
    setStudioStyle(item.style);
    setView('studio');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const isOwner = Boolean(user?.email === OWNER_EMAIL && user?.emailVerified);

  return (
    <div className="min-h-screen bg-[#0B0D10] text-[#F3F4F6] flex flex-col">
      {/* Top Bar — 3-zone contract */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0B0D10]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 md:px-10 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => {
              setView('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <img
              src={LOGO_IMAGE_URL}
              alt="Logotipo DR PAMI AI"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-md object-cover border border-white/10 shrink-0"
            />
            <span>DR PAMI AI</span>
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-neutral-300">
            <button
              type="button"
              onClick={() => {
                setView('studio');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                view === 'studio' ? 'text-amber-400' : ''
              }`}
            >
              Estúdio
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('galeria')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Galeria
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('planos')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Planos
            </button>
            <button
              type="button"
              onClick={() => {
                setView('owner');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                view === 'owner' ? 'text-amber-400' : ''
              }`}
            >
              Proprietário
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="px-4 py-2 text-xs font-semibold text-neutral-200 border border-white/15 rounded-md hover:bg-white/10 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sair</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleLogin()}
                className="px-4 py-2 text-xs font-semibold text-[#0B0D10] bg-amber-500 rounded-md hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
              >
                Entrar
              </button>
            )}

            <button
              type="button"
              aria-label="Abrir menu"
              onClick={() => setMobileMenuOpen((open) => !open)}
              className="md:hidden p-2 text-neutral-300 hover:text-white"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="md:hidden border-t border-white/10 bg-[#0B0D10] px-6 py-4 flex flex-col gap-3 text-sm font-medium text-neutral-200">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setView('studio');
              }}
              className="text-left py-2 hover:text-amber-400"
            >
              Estúdio
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('galeria')}
              className="text-left py-2 hover:text-amber-400"
            >
              Galeria
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('planos')}
              className="text-left py-2 hover:text-amber-400"
            >
              Planos
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setView('owner');
              }}
              className="text-left py-2 hover:text-amber-400"
            >
              Proprietário
            </button>
          </nav>
        )}
      </header>

      {authError && (
        <div role="alert" className="bg-red-500/15 border-b border-red-500/30 px-6 py-2.5 text-center text-xs text-red-200">
          {authError}
        </div>
      )}

      {stripeBanner && (
        <div role="status" className="bg-amber-500/15 border-b border-amber-500/30 px-6 py-2.5 text-center text-xs text-amber-200">
          {stripeBanner}
        </div>
      )}

      <main className="flex-1">
        {view === 'studio' ? (
          <StudioWorkspace
            user={user}
            authReady={authReady}
            profile={profile}
            initialPrompt={studioPrompt}
            initialStyle={studioStyle}
            onOpenPricing={() => navigateToSection('planos')}
            onRequireLogin={handleLogin}
            onProfileUpdate={(partial) =>
              setProfile((prev) => (prev ? { ...prev, ...partial } : prev))
            }
          />
        ) : view === 'owner' ? (
          <OwnerDashboard
            user={user}
            authReady={authReady}
            serverStatus={serverStatus}
            onRequireLogin={handleLogin}
          />
        ) : (
          <>
            {/* Hero */}
            <section className="relative overflow-hidden border-b border-white/10">
              <div className="absolute inset-0">
                {heroImgFailed ? (
                  <div className="w-full h-full bg-gradient-to-br from-[#1C2027] via-[#13161B] to-[#0B0D10]" />
                ) : (
                  <img
                    src={HERO_IMAGE_URL}
                    alt="Bastidores realistas de filmagem cinematográfica em rua europeia chuvosa sob iluminação quente"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover object-center"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-r from-[#0B0D10]/95 via-[#0B0D10]/75 to-[#0B0D10]/40" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D10] via-transparent to-[#0B0D10]/40" />
              </div>

              <div className="relative max-w-7xl mx-auto px-6 md:px-10 py-24 md:py-36">
                <div className="max-w-2xl">
                  <p className="text-sm font-medium text-amber-400">
                    {SITE_DOMAIN} · Estúdio cinematográfico de próxima geração
                  </p>
                  <h1 className="mt-4 text-4xl sm:text-5xl lg:text-[3.75rem] font-semibold tracking-tight leading-[1.08] text-white">
                    Vídeos realistas de 3 minutos ou mais a partir de um prompt
                  </h1>
                  <p className="mt-6 text-base md:text-lg text-neutral-300 leading-relaxed max-w-xl">
                    Dirija produções live-action cena por cena com continuidade de câmera, luz
                    natural e som cinematográfico. Planos acessíveis com pagamento global Visa.
                  </p>

                  <div className="mt-9 flex flex-wrap items-center gap-4">
                    <button
                      type="button"
                      onClick={() => {
                        setView('studio');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="px-6 py-3 text-sm font-semibold text-[#0B0D10] bg-amber-500 rounded-md hover:bg-amber-400 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <span>Abrir estúdio</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateToSection('planos')}
                      className="px-5 py-3 text-sm font-medium text-white border border-white/25 rounded-md hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
                    >
                      Ver planos e preços
                    </button>
                    <PWAInstallButton variant="hero" />
                  </div>

                  {isOwner && (
                    <p className="mt-5 text-xs text-amber-300/90">
                      Conectado como proprietário ({OWNER_EMAIL}).
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* Editorial Capabilities */}
            <section className="py-16 md:py-20 bg-[#0B0D10]">
              <div className="max-w-7xl mx-auto px-6 md:px-10">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-10 md:gap-12">
                  {CAPABILITIES.map((cap) => (
                    <div key={cap.num} className="border-t border-white/15 pt-6">
                      <span className="font-mono text-sm text-amber-400 tabular-nums">
                        {cap.num}
                      </span>
                      <h2 className="mt-2 text-xl font-semibold tracking-tight text-white">
                        {cap.title}
                      </h2>
                      <p className="mt-3 text-sm text-neutral-400 leading-relaxed">{cap.body}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <CinemaShowcase onUsePrompt={handleUseShowcasePrompt} />

            <PricingSection
              billingCycle={billingCycle}
              onBillingCycleChange={setBillingCycle}
              currency={currency}
              onCurrencyChange={setCurrency}
              currentPlanId={profile?.planStatus === 'active' ? profile.planId : 'none'}
              onSelectPlan={(plan) => setCheckoutPlan(plan)}
            />

            {/* FAQ */}
            <section className="py-20 border-t border-white/10">
              <div className="max-w-5xl mx-auto px-6 md:px-10">
                <h2 className="text-3xl font-semibold tracking-tight text-white">
                  Perguntas frequentes
                </h2>
                <div className="mt-10 grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-8">
                  {FAQS.map((item) => (
                    <div key={item.q} className="border-t border-white/10 pt-5">
                      <h3 className="text-base font-semibold text-white">{item.q}</h3>
                      <p className="mt-2 text-sm text-neutral-400 leading-relaxed">{item.a}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      <footer className="border-t border-white/10 bg-[#0B0D10] py-10">
        <div className="max-w-7xl mx-auto px-6 md:px-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-neutral-400">
          <div className="flex flex-wrap items-center gap-3">
            <img
              src={LOGO_IMAGE_URL}
              alt="Logotipo DR PAMI AI"
              referrerPolicy="no-referrer"
              className="w-6 h-6 rounded object-cover border border-white/10 shrink-0"
            />
            <span className="font-display font-semibold text-white text-sm">DR PAMI AI</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{SITE_DOMAIN}</span>
            <span aria-hidden="true">·</span>
            <span>© {new Date().getFullYear()} Todos os direitos reservados</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <PWAInstallButton variant="subtle" />
            <a href="/sitemap.xml" className="hover:text-white transition-colors">
              Sitemap
            </a>
            <a href="/robots.txt" className="hover:text-white transition-colors">
              Robots
            </a>
            <button
              type="button"
              onClick={() => navigateToSection('planos')}
              className="hover:text-white transition-colors"
            >
              Assinaturas Visa
            </button>
          </div>
        </div>
      </footer>

      <OfflineBanner />

      {checkoutPlan && (
        <VisaCheckoutModal
          plan={checkoutPlan}
          billingCycle={billingCycle}
          currency={currency}
          user={user}
          profile={profile}
          stripeGatewayReady={Boolean(serverStatus?.stripeGatewayReady)}
          stripeMode={serverStatus?.stripeMode || (serverStatus?.stripeGatewayReady ? 'test' : 'unconfigured')}
          onClose={() => setCheckoutPlan(null)}
          onRequireLogin={handleLogin}
          onSuccess={(updated) =>
            setProfile((prev) => ({
              uid: user?.uid || prev?.uid || '',
              displayName: updated.displayName || prev?.displayName || 'Assinante',
              email: user?.email || prev?.email || '',
              planId: updated.planId || prev?.planId || 'none',
              planStatus: updated.planStatus || 'active',
              billingCycle: updated.billingCycle || billingCycle,
              country: updated.country || prev?.country || 'Angola',
              currency: updated.currency || currency,
              scriptsRemaining: updated.scriptsRemaining ?? prev?.scriptsRemaining ?? 0,
              maxDurationSec: updated.maxDurationSec ?? prev?.maxDurationSec ?? 0,
              createdAt: prev?.createdAt,
            }))
          }
        />
      )}
    </div>
  );
}
