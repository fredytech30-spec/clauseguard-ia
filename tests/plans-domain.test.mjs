import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  CONTRACT_ROLES,
  CONTRACT_TYPES,
  NEGOTIATION_TONES,
  SUPPORTED_LANGS,
  isContractRole,
  isContractType,
  isLang,
  isNegotiationTone,
} from '../lib/domain/types.ts';
import {
  DEFAULT_STARTER_CREDITS,
  DEMO_TOP_UP_CREDITS,
  PRICING_CURRENCY,
  PRICING_PLANS,
  calculateDemoTopUpCredits,
  findPlanById,
  formatEurPrice,
  getLocalizedPricingPlans,
  getPlanById,
  getPlanSavingsPercent,
  getUnitAuditPriceCents,
} from '../lib/domain/plans.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

test('domain type guards validate supported roles, contract types, tones, and languages', () => {
  for (const role of CONTRACT_ROLES) {
    assert.equal(isContractRole(role), true);
  }
  for (const type of CONTRACT_TYPES) {
    assert.equal(isContractType(type), true);
  }
  for (const tone of NEGOTIATION_TONES) {
    assert.equal(isNegotiationTone(tone), true);
  }
  for (const lang of SUPPORTED_LANGS) {
    assert.equal(isLang(lang), true);
  }

  assert.equal(isContractRole('admin'), false);
  assert.equal(isContractType('mortgage'), false);
  assert.equal(isNegotiationTone('aggressive'), false);
  assert.equal(isLang('de'), false);
  assert.equal(isLang(null), false);
});

test('PRICING_PLANS enforces EUR single source of truth with monotonic unit savings', () => {
  assert.equal(PRICING_CURRENCY, 'EUR');
  assert.equal(DEFAULT_STARTER_CREDITS, 3);
  assert.equal(DEMO_TOP_UP_CREDITS, 5);
  assert.equal(PRICING_PLANS.length, 3);

  let prevUnitPrice = Number.POSITIVE_INFINITY;
  for (const plan of PRICING_PLANS) {
    assert.equal(plan.currency, 'EUR');
    assert.ok(Number.isInteger(plan.priceCents) && plan.priceCents > 0);
    assert.ok(Number.isInteger(plan.credits) && plan.credits > 0);
    const unitPrice = getUnitAuditPriceCents(plan);
    assert.ok(
      unitPrice < prevUnitPrice,
      `Expected unit price (${unitPrice}) to decrease across tiers`
    );
    prevUnitPrice = unitPrice;

    for (const lang of SUPPORTED_LANGS) {
      assert.ok(plan.copy[lang].name.trim().length > 0);
      assert.ok(plan.copy[lang].ctaLabel.trim().length > 0);
      assert.ok(plan.copy[lang].billingCtaLabel.trim().length > 0);
      assert.ok(plan.copy[lang].features.length >= 3);
    }
  }

  assert.equal(getPlanSavingsPercent(PRICING_PLANS[0]), 0);
  assert.equal(getPlanSavingsPercent(PRICING_PLANS[1]), 36);
  assert.equal(getPlanSavingsPercent(PRICING_PLANS[2]), 73);
});

test('formatEurPrice formats whole euros, decimals, and thousands deterministically in FR and EN', () => {
  assert.equal(formatEurPrice(900, 'fr'), '9 €');
  assert.equal(formatEurPrice(900, 'en'), '€9');
  assert.equal(formatEurPrice(580, 'fr'), '5,80 €');
  assert.equal(formatEurPrice(580, 'en'), '€5.80');
  assert.equal(formatEurPrice(900, 'fr', { forceDecimals: true }), '9,00 €');
  assert.equal(formatEurPrice(125000, 'fr'), '1 250 €');
  assert.equal(formatEurPrice(125000, 'en'), '€1,250');
  assert.equal(formatEurPrice(Number.NaN, 'en'), '€0');
});

test('plan lookup, localized view projection, and credit top-up arithmetic behave cleanly', () => {
  assert.equal(findPlanById('freelance-pack')?.credits, 5);
  assert.equal(findPlanById('unknown-plan'), undefined);
  assert.equal(getPlanById('studio-pro').priceCents, 4900);
  assert.throws(() => getPlanById('missing'), /Unknown ClauseGuard pricing plan/);

  const frPlans = getLocalizedPricingPlans('fr');
  const enPlans = getLocalizedPricingPlans('en');
  assert.equal(frPlans[1].priceFormatted, '29 €');
  assert.equal(frPlans[1].unitPriceFormatted, '5,80 €');
  assert.equal(enPlans[1].priceFormatted, '€29');
  assert.equal(enPlans[1].unitPriceFormatted, '€5.80');
  assert.equal(enPlans[2].unitPriceFormatted, '€2.45');

  assert.equal(calculateDemoTopUpCredits(3, 5), 8);
  assert.equal(calculateDemoTopUpCredits(-2, 5), 5);
  assert.equal(calculateDemoTopUpCredits(3, -1), 3);
});

test('UI entrypoints consume single EUR pricing source of truth without stale USD literals', () => {
  const pageSrc = fs.readFileSync(path.join(ROOT, 'app/page.tsx'), 'utf8');
  const billingSrc = fs.readFileSync(path.join(ROOT, 'components/VaultAndBilling.tsx'), 'utf8');
  const typesBarrelSrc = fs.readFileSync(path.join(ROOT, 'lib/types.ts'), 'utf8');

  assert.match(typesBarrelSrc, /export \* from '\.\/domain\/types'/);
  assert.match(pageSrc, /getLocalizedPricingPlans/);
  assert.match(billingSrc, /getLocalizedPricingPlans/);
  assert.doesNotMatch(billingSrc, /\$9|\$19|\$49/);
  assert.doesNotMatch(pageSrc, /\$9|\$19|\$49/);
});
