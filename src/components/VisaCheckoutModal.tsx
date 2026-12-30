import { useState, type FormEvent } from 'react';
import { addDoc, collection, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { CheckCircle2, CreditCard, Lock, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  type BillingCycle,
  GLOBAL_COUNTRIES,
  GLOBAL_CURRENCIES,
  getPlanDisplayPrice,
  type SubscriptionPlan,
} from '../lib/plans';
import type { UserProfile } from '../types';

interface VisaCheckoutModalProps {
  plan: SubscriptionPlan;
  billingCycle: BillingCycle;
  currency: string;
  user: User | null;
  profile: UserProfile | null;
  stripeGatewayReady: boolean;
  stripeMode?: 'live' | 'test' | 'unconfigured';
  onClose: () => void;
  onRequireLogin: () => Promise<User | null>;
  onSuccess: (updated: Partial<UserProfile>) => void;
}

function formatCardNumber(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiry(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  if (digits.length >= 3) {
    return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  }
  return digits;
}

export function VisaCheckoutModal({
  plan,
  billingCycle,
  currency: initialCurrency,
  user,
  profile,
  stripeGatewayReady,
  stripeMode = stripeGatewayReady ? 'test' : 'unconfigured',
  onClose,
  onRequireLogin,
  onSuccess,
}: VisaCheckoutModalProps) {
  const [currency, setCurrency] = useState(initialCurrency);
  const [country, setCountry] = useState(profile?.country || 'Angola');
  const [cardholderName, setCardholderName] = useState(user?.displayName || '');
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [stripeUrl, setStripeUrl] = useState('');
  const [receipt, setReceipt] = useState<{
    last4: string;
    totalFormatted: string;
    notice: string;
  } | null>(null);

  const price = getPlanDisplayPrice(plan, billingCycle, currency);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      let activeUser = user;
      if (!activeUser) {
        activeUser = await onRequireLogin();
        if (!activeUser) {
          setError('Faça login com sua conta Google para concluir a assinatura.');
          setSubmitting(false);
          return;
        }
      }

      if (stripeGatewayReady) {
        const stripeResp = await fetch('/api/payments/create-checkout-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            planId: plan.id,
            billingCycle,
            currency,
            country,
            userEmail: activeUser.email || '',
            userName: (cardholderName.trim() || activeUser.displayName || 'Assinante').slice(0, 120),
          }),
        });
        const stripeData = (await stripeResp.json()) as { url?: string; error?: string };
        if (!stripeResp.ok || !stripeData.url) {
          setError(stripeData.error || 'Não foi possível iniciar o Stripe Checkout.');
          setSubmitting(false);
          return;
        }
        setStripeUrl(stripeData.url);
        setSubmitting(false);
        return;
      }

      const response = await fetch('/api/payments/validate-visa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planId: plan.id,
          billingCycle,
          currency,
          country,
          cardholderName: cardholderName.trim() || activeUser.displayName || 'Assinante',
          cardNumber,
          expiry,
          cvv,
        }),
      });

      const data = (await response.json()) as {
        valid?: boolean;
        error?: string;
        cardLast4?: string;
        amountUsd?: number;
        amountLocal?: number;
        currency?: string;
        paymentStatus?: 'confirmed' | 'awaiting_gateway_key';
        scriptsGranted?: number;
        maxDurationSec?: number;
        gatewayNotice?: string;
      };

      if (!response.ok || !data.valid) {
        setError(data.error || 'Não foi possível validar o cartão Visa.');
        setSubmitting(false);
        return;
      }

      const safeLast4 = data.cardLast4 || '0000';
      const email = activeUser.email || '';
      const displayName = (cardholderName.trim() || activeUser.displayName || 'Assinante').slice(0, 120);

      try {
        await addDoc(collection(db, 'payments'), {
          userId: activeUser.uid,
          userEmail: email,
          userName: displayName,
          planId: plan.id,
          billingCycle,
          amountUsd: data.amountUsd ?? price.amountUsd,
          amountLocal: data.amountLocal ?? price.amountLocal,
          currency: data.currency ?? currency,
          country,
          cardBrand: 'Visa',
          cardLast4: safeLast4,
          paymentStatus: data.paymentStatus ?? 'awaiting_gateway_key',
          createdAt: serverTimestamp(),
        });
      } catch (fsErr) {
        handleFirestoreError(fsErr, OperationType.CREATE, 'payments');
      }

      const profileRef = doc(db, 'users', activeUser.uid);
      try {
        const existingSnap = await getDoc(profileRef);
        if (existingSnap.exists()) {
          await updateDoc(profileRef, {
            displayName,
            planId: plan.id,
            planStatus: 'active' as const,
            billingCycle,
            country,
            currency: data.currency ?? currency,
            scriptsRemaining: data.scriptsGranted ?? plan.scriptsPerMonth,
            maxDurationSec: data.maxDurationSec ?? plan.maxDurationSec,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(profileRef, {
            uid: activeUser.uid,
            displayName,
            email,
            planId: plan.id,
            planStatus: 'active' as const,
            billingCycle,
            country,
            currency: data.currency ?? currency,
            scriptsRemaining: data.scriptsGranted ?? plan.scriptsPerMonth,
            maxDurationSec: data.maxDurationSec ?? plan.maxDurationSec,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (fsErr) {
        handleFirestoreError(fsErr, OperationType.WRITE, `users/${activeUser.uid}`);
      }

      // Immediately clear sensitive card input from React state
      setCardNumber('');
      setCvv('');
      setExpiry('');

      onSuccess({
        planId: plan.id,
        planStatus: 'active',
        billingCycle,
        country,
        currency: data.currency ?? currency,
        scriptsRemaining: data.scriptsGranted ?? plan.scriptsPerMonth,
        maxDurationSec: data.maxDurationSec ?? plan.maxDurationSec,
        displayName,
      });

      setReceipt({
        last4: safeLast4,
        totalFormatted: price.totalFormatted,
        notice:
          data.gatewayNotice ||
          'Plano ativado na sua conta. Guarde este comprovante no histórico.',
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro inesperado ao processar a assinatura.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="visa-checkout-title"
    >
      <div className="w-full max-w-xl bg-[#13161B] border border-white/15 rounded-lg overflow-hidden my-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 id="visa-checkout-title" className="text-lg font-semibold text-white">
              Checkout Global Visa · {plan.name}
            </h2>
            <p className="text-xs text-neutral-400">
              {billingCycle === 'annual' ? 'Cobrança anual (-20%)' : 'Cobrança mensal'} · DR PAMI AI
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar checkout"
            className="p-2 text-neutral-400 hover:text-white rounded-md transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {receipt ? (
          <div className="p-6 md:p-8 text-center">
            <CheckCircle2 className="w-12 h-12 text-amber-400 mx-auto" aria-hidden="true" />
            <h3 className="mt-4 text-2xl font-semibold text-white">
              Assinatura {plan.name} ativada
            </h3>
            <p className="mt-2 text-sm text-neutral-300 font-mono tabular-nums">
              Visa terminado em •••• {receipt.last4} · {receipt.totalFormatted} ({currency})
            </p>
            <p className="mt-4 text-xs text-neutral-400 leading-relaxed max-w-md mx-auto">
              {receipt.notice}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-6 px-6 py-2.5 text-sm font-semibold bg-amber-500 text-[#0B0D10] rounded-md hover:bg-amber-400 transition-colors"
            >
              Ir para o Estúdio
            </button>
          </div>
        ) : stripeUrl ? (
          <div className="p-6 md:p-8 text-center space-y-4">
            <CheckCircle2 className="w-11 h-11 text-amber-400 mx-auto" aria-hidden="true" />
            <h3 className="text-xl font-semibold text-white">
              Checkout seguro Stripe pronto
            </h3>
            <p className="text-sm text-neutral-300 leading-relaxed max-w-md mx-auto">
              Clique abaixo para concluir o pagamento com cartão Visa diretamente na página oficial
              da Stripe.
            </p>
            <a
              href={stripeUrl}
              target="_top"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center px-6 py-3 text-sm font-semibold bg-amber-500 text-[#0B0D10] rounded-md hover:bg-amber-400 transition-colors"
            >
              Pagar {price.totalFormatted} na Stripe
            </a>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-5">
            <div className="flex items-center justify-between py-3 px-4 bg-[#0B0D10] border border-white/10 rounded-md">
              <div>
                <p className="text-sm font-medium text-white">Total devido hoje</p>
                <p className="text-xs text-neutral-400">
                  Até {Math.round(plan.maxDurationSec / 60)} min · {plan.maxResolution.toUpperCase()} · {plan.scriptsPerMonth} roteiros/mês
                </p>
              </div>
              <div className="text-right font-mono tabular-nums">
                <p className="text-xl font-semibold text-amber-400">{price.totalFormatted}</p>
                <p className="text-xs text-neutral-400">US${price.amountUsd}</p>
              </div>
            </div>

            {!stripeGatewayReady ? (
              <p className="text-xs text-amber-200/90 bg-amber-500/10 border border-amber-500/25 rounded-md p-3 leading-relaxed">
                O processamento de checkout valida o cartão Visa internacional e ativa o plano na
                plataforma sem gravar número completo ou CVV. Para liquidação financeira real na
                conta do proprietário, conecte STRIPE_SECRET_KEY nas variáveis do servidor.
              </p>
            ) : stripeMode === 'test' ? (
              <div
                role="note"
                className="text-xs text-amber-100 bg-amber-500/10 border border-amber-500/30 rounded-md p-3 space-y-1 leading-relaxed"
              >
                <p className="font-semibold text-amber-300">
                  Modo de teste Stripe ativo — nenhuma cobrança real será feita
                </p>
                <p className="text-amber-100/85">
                  Na próxima etapa você abrirá a página oficial da Stripe em ambiente de teste para
                  validar o fluxo completo de assinatura.
                </p>
              </div>
            ) : (
              <p className="text-xs text-emerald-200/90 bg-emerald-500/10 border border-emerald-500/25 rounded-md p-3 leading-relaxed">
                Pagamento seguro pela Stripe ativado. Na próxima etapa você será direcionado à
                página oficial da Stripe para digitar seu cartão Visa com criptografia.
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="checkout-country" className="block text-xs font-medium text-neutral-300 mb-1.5">
                  País de emissão do cartão
                </label>
                <select
                  id="checkout-country"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-[#0B0D10] border border-white/15 rounded-md text-white focus:border-amber-500"
                >
                  {GLOBAL_COUNTRIES.map((c) => (
                    <option key={c} value={c} className="bg-[#13161B]">
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="checkout-currency" className="block text-xs font-medium text-neutral-300 mb-1.5">
                  Moeda de visualização
                </label>
                <select
                  id="checkout-currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-[#0B0D10] border border-white/15 rounded-md text-white focus:border-amber-500"
                >
                  {GLOBAL_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code} className="bg-[#13161B]">
                      {c.code} · {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="card-name" className="block text-xs font-medium text-neutral-300 mb-1.5">
                {stripeGatewayReady ? 'Nome do assinante' : 'Nome impresso no cartão Visa'}
              </label>
              <input
                id="card-name"
                type="text"
                required
                value={cardholderName}
                onChange={(e) => setCardholderName(e.target.value)}
                placeholder="Ex: Maria Santos"
                autoComplete="cc-name"
                className="w-full h-10 px-3 text-sm bg-[#0B0D10] border border-white/15 rounded-md text-white placeholder:text-neutral-500 focus:border-amber-500"
              />
            </div>

            {!stripeGatewayReady && (
              <>
                <div>
                  <label htmlFor="card-number" className="block text-xs font-medium text-neutral-300 mb-1.5">
                    Número do cartão Visa
                  </label>
                  <div className="relative">
                    <input
                      id="card-number"
                      type="text"
                      inputMode="numeric"
                      required
                      value={cardNumber}
                      onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                      placeholder="4000 0000 0000 0000"
                      autoComplete="cc-number"
                      className="w-full h-10 pl-3 pr-16 text-sm font-mono tabular-nums bg-[#0B0D10] border border-white/15 rounded-md text-white placeholder:text-neutral-500 focus:border-amber-500"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1 text-xs font-semibold text-neutral-300">
                      <CreditCard className="w-4 h-4 text-amber-400" aria-hidden="true" />
                      VISA
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="card-expiry" className="block text-xs font-medium text-neutral-300 mb-1.5">
                      Validade (MM/AA)
                    </label>
                    <input
                      id="card-expiry"
                      type="text"
                      inputMode="numeric"
                      required
                      value={expiry}
                      onChange={(e) => setExpiry(formatExpiry(e.target.value))}
                      placeholder="08/29"
                      autoComplete="cc-exp"
                      className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#0B0D10] border border-white/15 rounded-md text-white placeholder:text-neutral-500 focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="card-cvv" className="block text-xs font-medium text-neutral-300 mb-1.5">
                      Código CVV
                    </label>
                    <input
                      id="card-cvv"
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      required
                      value={cvv}
                      onChange={(e) => setCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="•••"
                      autoComplete="cc-csc"
                      className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#0B0D10] border border-white/15 rounded-md text-white placeholder:text-neutral-500 focus:border-amber-500"
                    />
                  </div>
                </div>
              </>
            )}

            {error && (
              <p role="alert" className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-md p-3">
                {error}
              </p>
            )}

            <div className="flex items-center justify-between gap-4 pt-2">
              <div className="flex items-center gap-1.5 text-xs text-neutral-400">
                <Lock className="w-3.5 h-3.5 text-neutral-400 shrink-0" aria-hidden="true" />
                <span>
                  {stripeGatewayReady
                    ? 'Processado diretamente na Stripe.'
                    : 'Apenas os 4 dígitos finais são salvos no recibo.'}
                </span>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-2.5 text-sm font-semibold bg-amber-500 text-[#0B0D10] rounded-md hover:bg-amber-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                {submitting
                  ? stripeGatewayReady
                    ? 'Abrindo Stripe...'
                    : 'Validando Visa...'
                  : stripeGatewayReady
                    ? `Continuar para a Stripe · ${price.totalFormatted}`
                    : `Confirmar ${price.totalFormatted}`}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
