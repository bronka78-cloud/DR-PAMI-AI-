import { Check, CreditCard, Globe } from 'lucide-react';
import {
  type BillingCycle,
  GLOBAL_CURRENCIES,
  getPlanDisplayPrice,
  type PlanId,
  SUBSCRIPTION_PLANS,
  type SubscriptionPlan,
} from '../lib/plans';

interface PricingSectionProps {
  billingCycle: BillingCycle;
  onBillingCycleChange: (cycle: BillingCycle) => void;
  currency: string;
  onCurrencyChange: (currency: string) => void;
  currentPlanId: PlanId;
  onSelectPlan: (plan: SubscriptionPlan) => void;
}

export function PricingSection({
  billingCycle,
  onBillingCycleChange,
  currency,
  onCurrencyChange,
  currentPlanId,
  onSelectPlan,
}: PricingSectionProps) {
  return (
    <section id="planos" className="py-20 md:py-28 border-t border-white/10">
      <div className="max-w-7xl mx-auto px-6 md:px-10">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8 mb-12">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-amber-400">Planos de subscrição global</p>
            <h2 className="mt-2 text-3xl md:text-4xl font-semibold tracking-tight text-white">
              Preços transparentes com pagamento Visa em todo o mundo
            </h2>
            <p className="mt-3 text-sm md:text-base text-neutral-400 leading-relaxed">
              A criação e direção de vídeos no DR PAMI AI é exclusiva para assinantes. Escolha sua
              duração máxima e pague na moeda do seu país com cartão Visa internacional.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div
              role="group"
              aria-label="Ciclo de cobrança"
              className="flex items-center p-1 bg-[#13161B] border border-white/10 rounded-lg"
            >
              <button
                type="button"
                onClick={() => onBillingCycleChange('monthly')}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  billingCycle === 'monthly'
                    ? 'bg-amber-500 text-[#0B0D10]'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                Mensal
              </button>
              <button
                type="button"
                onClick={() => onBillingCycleChange('annual')}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  billingCycle === 'annual'
                    ? 'bg-amber-500 text-[#0B0D10]'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                Anual (-20%)
              </button>
            </div>

            <label className="flex items-center gap-2 bg-[#13161B] border border-white/10 rounded-lg px-3 py-2 text-xs text-neutral-300">
              <Globe className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
              <span className="sr-only">Moeda local</span>
              <select
                value={currency}
                onChange={(e) => onCurrencyChange(e.target.value)}
                className="bg-transparent text-white font-medium focus:outline-none cursor-pointer pr-1"
              >
                {GLOBAL_CURRENCIES.map((curr) => (
                  <option key={curr.code} value={curr.code} className="bg-[#13161B] text-white">
                    {curr.code} · {curr.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 items-stretch">
          {SUBSCRIPTION_PLANS.map((plan) => {
            const price = getPlanDisplayPrice(plan, billingCycle, currency);
            const isCurrent = currentPlanId === plan.id;

            return (
              <div
                key={plan.id}
                className={`flex flex-col rounded-lg border p-6 transition-colors ${
                  plan.featured
                    ? 'border-amber-500/70 bg-[#171A21]'
                    : 'border-white/10 bg-[#13161B]'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-xl font-semibold text-white">{plan.name}</h3>
                  {plan.featured && (
                    <span className="text-xs font-medium text-amber-400 whitespace-nowrap shrink-0">
                      Mais escolhido
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm text-neutral-400">{plan.audience}</p>

                <div className="mt-6 pb-6 border-b border-white/10">
                  <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
                    <span className="text-3xl font-semibold text-white">
                      {price.perMonthFormatted}
                    </span>
                    <span className="text-xs text-neutral-400">/mês</span>
                  </div>
                  <p className="mt-1.5 text-xs text-neutral-400 font-mono tabular-nums">
                    {billingCycle === 'annual'
                      ? `Cobrado anualmente (${price.totalFormatted}/ano)`
                      : `Equivalente a US$${plan.monthlyUsd}/mês · Cancele quando quiser`}
                  </p>
                </div>

                <ul className="mt-6 space-y-3 flex-1 text-sm text-neutral-200">
                  {plan.highlights.map((line) => (
                    <li key={line} className="flex items-start gap-2.5">
                      <Check
                        className="w-4 h-4 text-amber-400 mt-0.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  onClick={() => onSelectPlan(plan)}
                  className={`mt-8 w-full py-2.5 px-4 text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    isCurrent
                      ? 'border border-amber-500/60 text-amber-300 bg-amber-500/10 hover:bg-amber-500/20'
                      : plan.featured
                        ? 'bg-amber-500 text-[#0B0D10] hover:bg-amber-400'
                        : 'bg-white/10 text-white hover:bg-white/15'
                  }`}
                >
                  {isCurrent ? 'Plano ativo · Renovar' : `Assinar ${plan.name}`}
                </button>
              </div>
            );
          })}
        </div>

        <div className="mt-12 overflow-x-auto border border-white/10 rounded-lg bg-[#13161B]">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-neutral-400">
                <th className="py-3.5 px-5 font-medium">Comparativo técnico</th>
                {SUBSCRIPTION_PLANS.map((plan) => (
                  <th key={plan.id} className="py-3.5 px-4 font-semibold text-white">
                    {plan.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-neutral-200 font-mono tabular-nums">
              <tr>
                <td className="py-3 px-5 font-sans text-neutral-300">Duração máxima por vídeo</td>
                {SUBSCRIPTION_PLANS.map((plan) => (
                  <td key={plan.id} className="py-3 px-4">
                    {plan.maxDurationSec >= 60
                      ? `${Math.round(plan.maxDurationSec / 60)} min (${plan.maxDurationSec}s)`
                      : `${plan.maxDurationSec}s`}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-5 font-sans text-neutral-300">Resolução máxima</td>
                {SUBSCRIPTION_PLANS.map((plan) => (
                  <td key={plan.id} className="py-3 px-4 uppercase">
                    {plan.maxResolution}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-5 font-sans text-neutral-300">Roteiros dirigidos / mês</td>
                {SUBSCRIPTION_PLANS.map((plan) => (
                  <td key={plan.id} className="py-3 px-4">
                    {plan.scriptsPerMonth}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-5 font-sans text-neutral-300">Cenas contínuas por filme</td>
                {SUBSCRIPTION_PLANS.map((plan) => (
                  <td key={plan.id} className="py-3 px-4">
                    Até {plan.maxScenesPerProject}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-5 font-sans text-neutral-300">Licença comercial global</td>
                {SUBSCRIPTION_PLANS.map((plan) => (
                  <td key={plan.id} className="py-3 px-4 font-sans">
                    {plan.commercialLicense ? 'Incluída' : 'Uso pessoal'}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 text-xs text-neutral-400">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            <span>
              Pagamentos aceitos por cartão Visa internacional em mais de 190 países e territórios.
            </span>
          </div>
          <span>Valores exibidos em {currency} com conversão de referência sobre USD.</span>
        </div>
      </div>
    </section>
  );
}
