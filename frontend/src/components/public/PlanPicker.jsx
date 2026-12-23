import React from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarDays, Gem } from 'lucide-react';
import { PLAN_PERIODS, paidPlansFor } from '../../constants/pricing';
import { SelectField } from './Input';

const groupDigits = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/*
 * The tariff chosen on the landing page, shown (and changeable) on the registration form.
 * Lives in the URL, so a refresh or the back button keeps the choice.
 */
export default function PlanPicker({ type, plan, period, onChange }) {
    const { t } = useTranslation();
    const paid = paidPlansFor(type);
    const copyKey = type === 'SCHOOL' ? 'schoolPlans' : 'plans';
    const names = paid.map((p) => t(`pub.home.pricing.${copyKey}.${p.id}.name`));
    const periods = PLAN_PERIODS.map((m) => t(`pub.home.pricing.periods.${m}`));
    const planName = t(`pub.home.pricing.${copyKey}.${plan.id}.name`);

    return (
        <section className="reg-plan" aria-label={t('pub.register.planTitle')}>
            <div className="reg-plan__head">
                <span className="reg-plan__title">{t('pub.register.planTitle')}</span>
                <span className="reg-plan__price">
                    <strong>{groupDigits(plan.prices[period])}</strong> {t('pub.home.pricing.currency')} {t(`pub.home.pricing.perPeriod.${period}`)}
                </span>
            </div>
            <div className="reg-plan__fields">
                <SelectField
                    label={t('pub.register.planLabel')}
                    icon={Gem}
                    options={names}
                    value={planName}
                    onChange={(e) => onChange({ plan: paid[names.indexOf(e.target.value)].id, period })}
                />
                <SelectField
                    label={t('pub.register.periodLabel')}
                    icon={CalendarDays}
                    options={periods}
                    value={t(`pub.home.pricing.periods.${period}`)}
                    onChange={(e) => onChange({ plan: plan.id, period: PLAN_PERIODS[periods.indexOf(e.target.value)] })}
                />
            </div>
            <p className="reg-plan__note">{t('pub.register.planNote')}</p>
        </section>
    );
}
