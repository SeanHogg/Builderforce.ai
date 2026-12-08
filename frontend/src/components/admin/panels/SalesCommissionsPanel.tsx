import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { salesApi, type SalesCommissionRule, type SalesPricing } from '@/lib/salesApi';
import { useErrorMessage } from '@/i18n/useErrorMessage';
import { useFormat } from '@/i18n/useFormat';
import { usePlanName } from '@/lib/usePlanName';
import { commissionPriceBasis, type CommissionPriceKey } from './salesCommissionPrice';
export default function SalesCommissionsPanel() {
  const t = useTranslations('admin.commissionsPanel');
  const errorMessage = useErrorMessage();
  const fmt = useFormat();
  const planName = usePlanName();
  const [rules, setRules] = useState<SalesCommissionRule[]>([]);
  const [pricing, setPricing] = useState<SalesPricing | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => { salesApi.commissionRules().then((data) => { setRules(data.rules); setPricing(data.pricing); }).catch((error) => setMessage(errorMessage(error))); }, [errorMessage]);
  const percent = (bps: number) => bps / 100;
  const update = (key: string, field: 'referralBps' | 'salesBps', value: string) => setRules((current) => current.map((rule) => rule.ruleKey === key ? { ...rule, [field]: Math.max(0, Math.min(10000, Math.round((Number(value) || 0) * 100))) } : rule));
  const price = (rule: SalesCommissionRule) => commissionPriceBasis(rule, pricing, fmt.money, (key: CommissionPriceKey, amount) => t(`price.${key}`, { amount }));
  async function save() {
    setSaving(true); setMessage(null);
    try {
      const result = await salesApi.saveCommissionRules(rules.map((rule) => ({ plan: rule.plan, billingCycle: rule.billingCycle, referralPercent: percent(rule.referralBps), salesPercent: percent(rule.salesBps) })));
      setRules(result.rules); setMessage(t('saved'));
    } catch (error) { setMessage(errorMessage(error)); }
    finally { setSaving(false); }
  }
  const rateInput = (rule: SalesCommissionRule, field: 'referralBps' | 'salesBps', label: string) => (
    <input aria-label={label} type="number" min="0" max="100" step="0.25" value={percent(rule[field])} onChange={(event) => update(rule.ruleKey, field, event.target.value)} style={{ width: 100 }} />
  );
  return <section>
    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 20, alignItems: 'start', marginBottom: 20 }}>
      <div><h2 style={{ margin: 0 }}>{t('title')}</h2><p className="text-muted">{t('lead')}</p></div>
      <button className="btn-primary" disabled={saving || !rules.length} onClick={() => void save()}>{saving ? t('saving') : t('save')}</button>
    </div>
    {message && <p className="text-muted">{message}</p>}
    <div className="table-wrap"><table className="data-table"><thead><tr><th>{t('plan')}</th><th>{t('priceBasis')}</th><th>{t('referral')}</th><th>{t('salesAssisted')}</th></tr></thead><tbody>
      {rules.map((rule) => <tr key={rule.ruleKey}><td><strong>{planName(rule.plan === 'teams' ? 'teams' : 'pro')}</strong><div className="text-muted">{rule.billingCycle}</div></td><td>{price(rule)}</td><td>{rateInput(rule, 'referralBps', t('referralAria', { rule: rule.ruleKey }))}</td><td>{rateInput(rule, 'salesBps', t('salesAria', { rule: rule.ruleKey }))}</td></tr>)}
    </tbody></table></div>
  </section>;
}
