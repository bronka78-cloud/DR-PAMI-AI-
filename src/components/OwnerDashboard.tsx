import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { Check, Copy, Download, ExternalLink, Globe, Landmark, Lock, Search } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatMoney, GLOBAL_COUNTRIES, GLOBAL_CURRENCIES, OWNER_EMAIL, SITE_DOMAIN } from '../lib/plans';
import type { OwnerSettings, PaymentRecord, ServerConfigStatus, UserProfile } from '../types';

interface OwnerDashboardProps {
  user: User | null;
  authReady: boolean;
  serverStatus: ServerConfigStatus | null;
  onRequireLogin: () => Promise<User | null>;
}

export function OwnerDashboard({
  user,
  authReady,
  serverStatus,
  onRequireLogin,
}: OwnerDashboardProps) {
  const isOwner = Boolean(user?.email === OWNER_EMAIL && user?.emailVerified);

  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [subscribers, setSubscribers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'confirmed' | 'awaiting_gateway_key'>('all');

  const [settings, setSettings] = useState<OwnerSettings>({
    ownerId: user?.uid || '',
    beneficiaryName: 'DR PAMI AI',
    bankName: '',
    ibanOrAccount: '',
    swiftBic: '',
    payoutCountry: 'Angola',
    payoutCurrency: 'USD',
    customDomain: SITE_DOMAIN,
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [copiedSitemap, setCopiedSitemap] = useState(false);

  const liveBaseUrl = (
    serverStatus?.publicBaseUrl ||
    (typeof window !== 'undefined' ? window.location.origin : `https://${SITE_DOMAIN}`)
  ).replace(/\/+$/, '');
  const sitemapUrl = `${liveBaseUrl}/sitemap.xml`;
  const stripeMode =
    serverStatus?.stripeMode || (serverStatus?.stripeGatewayReady ? 'test' : 'unconfigured');

  async function handleCopySitemap() {
    try {
      await navigator.clipboard.writeText(sitemapUrl);
      setCopiedSitemap(true);
      setTimeout(() => setCopiedSitemap(false), 2500);
    } catch {
      setCopiedSitemap(false);
    }
  }

  useEffect(() => {
    if (!authReady || !isOwner || !user) return;
    let cancelled = false;

    async function loadAdminData() {
      setLoading(true);
      try {
        const paySnap = await getDocs(query(collection(db, 'payments'), limit(100)));
        if (!cancelled) {
          const sorted = paySnap.docs
            .map((d) => ({ id: d.id, ...d.data() }) as PaymentRecord)
            .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
          setPayments(sorted);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'payments');
      }

      try {
        const usersSnap = await getDocs(query(collection(db, 'users'), limit(100)));
        if (!cancelled) {
          setSubscribers(usersSnap.docs.map((d) => d.data() as UserProfile));
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'users');
      }

      try {
        const settingSnap = await getDoc(doc(db, 'settings', 'owner_payout'));
        if (settingSnap.exists() && !cancelled) {
          setSettings(settingSnap.data() as OwnerSettings);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, 'settings/owner_payout');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadAdminData();
    return () => {
      cancelled = true;
    };
  }, [authReady, isOwner, user]);

  const filteredPayments = useMemo(() => {
    return payments.filter((p) => {
      if (statusFilter !== 'all' && p.paymentStatus !== statusFilter) return false;
      if (!searchTerm.trim()) return true;
      const needle = searchTerm.toLowerCase();
      return (
        p.userName.toLowerCase().includes(needle) ||
        p.userEmail.toLowerCase().includes(needle) ||
        p.country.toLowerCase().includes(needle) ||
        p.planId.toLowerCase().includes(needle)
      );
    });
  }, [payments, searchTerm, statusFilter]);

  const totalRevenueUsd = useMemo(
    () => payments.reduce((sum, p) => sum + (Number(p.amountUsd) || 0), 0),
    [payments],
  );
  const activeSubscribersCount = useMemo(
    () => subscribers.filter((u) => u.planStatus === 'active').length,
    [subscribers],
  );

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    if (!user || !isOwner) return;
    setSavingSettings(true);
    setSavedBanner(false);
    try {
      await setDoc(doc(db, 'settings', 'owner_payout'), {
        ownerId: user.uid,
        beneficiaryName: settings.beneficiaryName.trim().slice(0, 140),
        bankName: settings.bankName.trim().slice(0, 140),
        ibanOrAccount: settings.ibanOrAccount.trim().slice(0, 80),
        swiftBic: settings.swiftBic.trim().slice(0, 24),
        payoutCountry: settings.payoutCountry.trim().slice(0, 80),
        payoutCurrency: settings.payoutCurrency.trim().slice(0, 8),
        customDomain: settings.customDomain.trim().slice(0, 120) || SITE_DOMAIN,
        updatedAt: serverTimestamp(),
      });
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 3000);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/owner_payout');
    } finally {
      setSavingSettings(false);
    }
  }

  function handleExportCsv() {
    const header = ['Nome', 'Email', 'Plano', 'Ciclo', 'Pais', 'Cartao', 'Valor USD', 'Moeda Local', 'Valor Local', 'Status'];
    const rows = filteredPayments.map((p) => [
      p.userName,
      p.userEmail,
      p.planId,
      p.billingCycle,
      p.country,
      `${p.cardBrand} **** ${p.cardLast4}`,
      String(p.amountUsd),
      p.currency,
      String(p.amountLocal),
      p.paymentStatus,
    ]);
    const csv = [header, ...rows]
      .map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dr-pami-ai-pagamentos-visa.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!isOwner) {
    return (
      <section className="py-20 md:py-28">
        <div className="max-w-xl mx-auto px-6 text-center">
          <div className="border border-white/10 bg-[#13161B] rounded-lg p-8 md:p-10">
            <Lock className="w-10 h-10 text-amber-400 mx-auto" aria-hidden="true" />
            <h1 className="mt-4 text-2xl font-semibold text-white">
              Área exclusiva do proprietário
            </h1>
            <p className="mt-3 text-sm text-neutral-400 leading-relaxed">
              O painel financeiro, gestão de assinaturas Visa, conta bancária de recebimento e
              configurações de SEO do domínio <span className="text-white">{SITE_DOMAIN}</span> são
              restritos à conta verificada do gerente ({OWNER_EMAIL}).
            </p>
            {!user && (
              <button
                type="button"
                onClick={() => void onRequireLogin()}
                className="mt-6 px-6 py-2.5 text-sm font-semibold bg-amber-500 text-[#0B0D10] rounded-md hover:bg-amber-400 transition-colors"
              >
                Entrar com Google
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="py-12 md:py-16">
      <div className="max-w-7xl mx-auto px-6 md:px-10 space-y-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-white/10">
          <div>
            <p className="text-sm font-medium text-amber-400">Administração DR PAMI AI</p>
            <h1 className="mt-1 text-3xl md:text-4xl font-semibold tracking-tight text-white">
              Painel do proprietário e gerente
            </h1>
          </div>
          <p className="text-xs font-mono text-neutral-400">{OWNER_EMAIL}</p>
        </div>

        {/* KPI row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="border border-white/10 bg-[#13161B] rounded-lg p-5">
            <p className="text-xs text-neutral-400">Volume registrado (USD)</p>
            <p className="mt-2 text-3xl font-semibold font-mono tabular-nums text-white">
              {formatMoney(totalRevenueUsd, 'USD')}
            </p>
          </div>
          <div className="border border-white/10 bg-[#13161B] rounded-lg p-5">
            <p className="text-xs text-neutral-400">Conversão ({settings.payoutCurrency})</p>
            <p className="mt-2 text-3xl font-semibold font-mono tabular-nums text-amber-400">
              {formatMoney(totalRevenueUsd, settings.payoutCurrency)}
            </p>
          </div>
          <div className="border border-white/10 bg-[#13161B] rounded-lg p-5">
            <p className="text-xs text-neutral-400">Assinantes ativos</p>
            <p className="mt-2 text-3xl font-semibold font-mono tabular-nums text-white">
              {activeSubscribersCount}
            </p>
          </div>
          <div className="border border-white/10 bg-[#13161B] rounded-lg p-5">
            <p className="text-xs text-neutral-400">Pagamentos Visa</p>
            <p className="mt-2 text-3xl font-semibold font-mono tabular-nums text-white">
              {payments.length}
            </p>
          </div>
        </div>

        {/* Payments Ledger */}
        <div className="border border-white/10 bg-[#13161B] rounded-lg overflow-hidden">
          <div className="p-6 border-b border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-white">Histórico de pagamentos Visa</h2>
              <p className="text-xs text-neutral-400">
                Assinaturas registradas globalmente. Números completos e CVV nunca são armazenados.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Filtrar nome, país ou plano"
                  className="h-9 pl-9 pr-3 text-xs bg-[#0B0D10] border border-white/15 rounded-md text-white placeholder:text-neutral-500 focus:border-amber-500"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'confirmed' | 'awaiting_gateway_key')}
                aria-label="Filtrar status"
                className="h-9 px-3 text-xs bg-[#0B0D10] border border-white/15 rounded-md text-white"
              >
                <option value="all" className="bg-[#13161B]">Todos os status</option>
                <option value="confirmed" className="bg-[#13161B]">Confirmado</option>
                <option value="awaiting_gateway_key" className="bg-[#13161B]">Aguardando gateway</option>
              </select>
              <button
                type="button"
                onClick={handleExportCsv}
                className="h-9 px-3.5 text-xs font-semibold text-neutral-200 border border-white/15 rounded-md hover:bg-white/5 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Exportar CSV</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            {loading ? (
              <div className="p-6 space-y-3">
                <div className="h-10 bg-white/5 rounded animate-pulse" />
                <div className="h-10 bg-white/5 rounded animate-pulse" />
              </div>
            ) : filteredPayments.length === 0 ? (
              <p className="p-8 text-sm text-neutral-400 text-center">
                Nenhum pagamento Visa corresponde aos filtros atuais.
              </p>
            ) : (
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-xs text-neutral-400">
                    <th className="py-3 px-5 font-medium">Assinante</th>
                    <th className="py-3 px-4 font-medium">País</th>
                    <th className="py-3 px-4 font-medium">Plano</th>
                    <th className="py-3 px-4 font-medium">Cartão</th>
                    <th className="py-3 px-4 font-medium text-right">Valor (USD)</th>
                    <th className="py-3 px-5 font-medium">Situação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredPayments.map((pay) => (
                    <tr key={pay.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-5">
                        <p className="font-medium text-white">{pay.userName}</p>
                        <p className="text-xs text-neutral-400">{pay.userEmail}</p>
                      </td>
                      <td className="py-3 px-4 text-neutral-300">{pay.country}</td>
                      <td className="py-3 px-4 capitalize text-neutral-200">
                        {pay.planId} · {pay.billingCycle === 'annual' ? 'anual' : 'mensal'}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-neutral-300">
                        Visa •••• {pay.cardLast4}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right text-white">
                        US${pay.amountUsd}
                      </td>
                      <td className="py-3 px-5 text-xs text-neutral-300">
                        {pay.paymentStatus === 'confirmed'
                          ? 'Liquidado'
                          : pay.paymentStatus === 'refunded'
                            ? 'Estornado'
                            : 'Aguardando STRIPE_SECRET_KEY'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Payout Bank Form */}
          <form onSubmit={handleSaveSettings} className="border border-white/10 bg-[#13161B] rounded-lg p-6 space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-white/10">
              <Landmark className="w-5 h-5 text-amber-400" aria-hidden="true" />
              <h2 className="text-lg font-semibold text-white">Conta de recebimento global</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="owner-beneficiary" className="block text-xs font-medium text-neutral-300 mb-1.5">
                  Nome do titular / empresa
                </label>
                <input
                  id="owner-beneficiary"
                  type="text"
                  value={settings.beneficiaryName}
                  onChange={(e) => setSettings({ ...settings, beneficiaryName: e.target.value })}
                  className="w-full h-10 px-3 text-sm bg-[#0B0D10] border border-white/15 rounded-md text-white focus:border-amber-500"
                />
              </div>
              <div>
                <label htmlFor="owner-bank" className="block text-xs font-medium text-neutral-300 mb-1.5">
                  Banco
                </label>
                <input
                  id="owner-bank"
                  type="text"
                  value={settings.bankName}
                  onChange={(e) => setSettings({ ...settings, bankName: e.target.value })}
                  placeholder="Ex: BAI, Millennium, Wise, Mercury"
                  className="w-full h-10 px-3 text-sm bg-[#0B0D10] border border-white/15 rounded-md text-white placeholder:text-neutral-500 focus:border-amber-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="owner-iban" className="block text-xs font-medium text-neutral-300 mb-1.5">
                  IBAN ou número da conta
                </label>
                <input
                  id="owner-iban"
                  type="text"
                  value={settings.ibanOrAccount}
                  onChange={(e) => setSettings({ ...settings, ibanOrAccount: e.target.value })}
                  placeholder="AO06 / PT50 / US..."
                  className="w-full h-10 px-3 text-sm font-mono bg-[#0B0D10] border border-white/15 rounded-md text-white placeholder:text-neutral-500 focus:border-amber-500"
                />
              </div>
              <div>
                <label htmlFor="owner-swift" className="block text-xs font-medium text-neutral-300 mb-1.5">
                  Código SWIFT / BIC
                </label>
                <input
                  id="owner-swift"
                  type="text"
                  value={settings.swiftBic}
                  onChange={(e) => setSettings({ ...settings, swiftBic: e.target.value })}
                  placeholder="Ex: BAIPAOLU"
                  className="w-full h-10 px-3 text-sm font-mono bg-[#0B0D10] border border-white/15 rounded-md text-white placeholder:text-neutral-500 focus:border-amber-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="owner-country" className="block text-xs font-medium text-neutral-300 mb-1.5">
                  País
                </label>
                <select
                  id="owner-country"
                  value={settings.payoutCountry}
                  onChange={(e) => setSettings({ ...settings, payoutCountry: e.target.value })}
                  className="w-full h-10 px-3 text-sm bg-[#0B0D10] border border-white/15 rounded-md text-white"
                >
                  {GLOBAL_COUNTRIES.map((c) => (
                    <option key={c} value={c} className="bg-[#13161B]">{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="owner-currency" className="block text-xs font-medium text-neutral-300 mb-1.5">
                  Moeda
                </label>
                <select
                  id="owner-currency"
                  value={settings.payoutCurrency}
                  onChange={(e) => setSettings({ ...settings, payoutCurrency: e.target.value })}
                  className="w-full h-10 px-3 text-sm bg-[#0B0D10] border border-white/15 rounded-md text-white"
                >
                  {GLOBAL_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code} className="bg-[#13161B]">{c.code}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="owner-domain" className="block text-xs font-medium text-neutral-300 mb-1.5">
                  Domínio
                </label>
                <input
                  id="owner-domain"
                  type="text"
                  value={settings.customDomain}
                  onChange={(e) => setSettings({ ...settings, customDomain: e.target.value })}
                  className="w-full h-10 px-3 text-sm font-mono bg-[#0B0D10] border border-white/15 rounded-md text-white"
                />
              </div>
            </div>

            <div className="pt-2 flex items-center justify-between gap-4">
              {savedBanner ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-amber-400">
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>Dados salvos com segurança</span>
                </span>
              ) : (
                <span className="text-xs text-neutral-400">
                  Stripe:{' '}
                  {stripeMode === 'live'
                    ? 'modo real ativo'
                    : stripeMode === 'test'
                      ? 'modo de teste ativo'
                      : 'pendente no servidor'}
                </span>
              )}
              <button
                type="submit"
                disabled={savingSettings}
                className="px-5 py-2.5 text-sm font-semibold bg-amber-500 text-[#0B0D10] rounded-md hover:bg-amber-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                {savingSettings ? 'Salvando...' : 'Salvar conta'}
              </button>
            </div>
          </form>

          {/* Free Publishing & Google Search Console Checklist */}
          <div className="border border-white/10 bg-[#13161B] rounded-lg p-6 space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-white/10">
              <Globe className="w-5 h-5 text-amber-400" aria-hidden="true" />
              <h2 className="text-lg font-semibold text-white">Publicação gratuita e Google</h2>
            </div>

            <div className="bg-[#0B0D10] border border-white/10 rounded-md p-3.5 space-y-2">
              <p className="text-xs text-neutral-400">Link do sitemap pronto para o Google:</p>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <code className="flex-1 text-xs font-mono text-amber-300 break-all">
                  {sitemapUrl}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopySitemap()}
                  className="px-3 py-1.5 text-xs font-medium text-[#0B0D10] bg-amber-500 rounded hover:bg-amber-400 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {copiedSitemap ? (
                    <>
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copiar link</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <ul className="space-y-3 text-sm text-neutral-200">
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" aria-hidden="true" />
                <span>
                  <strong className="font-medium text-white">1. SEO e WhatsApp prontos:</strong>{' '}
                  título, descrição, dados JSON-LD, imagem absoluta e sitemap apontam
                  automaticamente para o endereço real publicado.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" aria-hidden="true" />
                <span>
                  <strong className="font-medium text-white">2. Logotipo e app instalável:</strong>{' '}
                  ícones, favicon e manifesto PWA estão prontos para abrir no Chrome e celular.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    stripeMode === 'live' ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                  aria-hidden="true"
                />
                <span>
                  <strong className="font-medium text-white">
                    3. Stripe:{' '}
                    {stripeMode === 'live'
                      ? 'modo real ativo'
                      : stripeMode === 'test'
                        ? 'modo de teste ativo'
                        : 'não configurado'}
                    :
                  </strong>{' '}
                  {stripeMode === 'live'
                    ? 'assinaturas reais prontas para liquidação bancária.'
                    : stripeMode === 'test'
                      ? 'clientes veem aviso claro de teste; troque por sk_live_ quando a Stripe aprovar os saques.'
                      : 'adicione STRIPE_SECRET_KEY em Settings > Secrets para ativar.'}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" aria-hidden="true" />
                <span>
                  <strong className="font-medium text-white">4. Aparecer no Google:</strong> clique
                  em <strong>Publish</strong> no AI Studio, depois abra o Google Search Console,
                  adicione o link público e cole o sitemap acima.
                </span>
              </li>
            </ul>

            <div className="pt-2 flex flex-wrap gap-3">
              <a
                href="https://search.google.com/search-console"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 text-xs font-semibold text-[#0B0D10] bg-amber-500 rounded-md hover:bg-amber-400 transition-colors inline-flex items-center gap-1.5"
              >
                <span>Abrir Google Search Console</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
              <a
                href="/sitemap.xml"
                target="_blank"
                rel="noreferrer"
                className="px-3.5 py-2 text-xs font-medium text-neutral-200 border border-white/15 rounded-md hover:bg-white/5 transition-colors"
              >
                Abrir sitemap.xml
              </a>
              <a
                href="/robots.txt"
                target="_blank"
                rel="noreferrer"
                className="px-3.5 py-2 text-xs font-medium text-neutral-200 border border-white/15 rounded-md hover:bg-white/5 transition-colors"
              >
                Abrir robots.txt
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
