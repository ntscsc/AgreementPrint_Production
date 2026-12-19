# Agent code discount handoff

Implemented one global flat discount, default INR 30 (3000 paise), in the existing versioned Pricing Management configuration. INR 0 disables the discount without removing referral attribution. Supported settings are integer paise from 0 to 999999999; the admin form accepts INR with at most two decimal places.

Checkout uses server quotes for the original amount, actual discount and payable total. Valid codes are normalized and checked for an active broker. Repeated application cannot accumulate discounts; removing or replacing the code recalculates the quote. An invalid replacement clears the previous referral. Existing payment attempts continue to lock referral and delivery details.

The order's existing pricingSnapshot stores originalAmount, agentCodeDiscount and totalAmount. Before a new gateway order, the backend recalculates and checks the current pricing revision and amount. A changed quote returns PRICING_CHANGED; checkout refreshes and clears customer confirmation. Existing gateway orders are resumed and verified against their saved payment amount and currency, regardless of subsequent admin changes.

There is no zero-payment flow. Discounts are capped to retain INR 1 payable; checkout displays the actual discount and explains the cap. Source: https://github.com/razorpay/markdown-docs/blob/master/api/orders/create.md (Orders API minimum amount). Stamp and courier prices remain itemized. Referral commission retains its existing pre-discount agreement basis, excluding courier. No other offer/stacking mechanism or separate tax calculation exists in this pricing flow.

## Migration and deployment

No dependency, Prisma model or environment-variable changes are required. No seed/reset command is required. Keep the new migration in the changes submitted for review.

Before deploying the reviewed code, configure the existing DIRECT_URL to the privileged direct/session PostgreSQL connection used for migrations. From the repository root:

```powershell
cd backend
npm run prisma:status
npm run prisma:deploy
npm run prisma:status
npm run prisma:generate
npm run build
cd ../frontend
npm run build
```

The new migration is `20261217000000_agent_code_discount`. It backfills absent agentCodeDiscountPaise JSON keys and preserves existing keys, including zero. It does not alter historical order/payment snapshots. All migrations and a twice-repeated backfill were verified on a separate local database; zero and a custom value survived the rerun. Run migrations through the existing migration owner connection, not the restricted runtime role. Release backend and frontend together after migration; reload Admin > Pricing Management and confirm the saved discount.

No production database was changed. Nothing was committed, pushed or deployed. No live payment credentials were used. implementation.txt was left untouched.

## Verification

- Backend typecheck and build passed.
- Root tests: 5 passed. Frontend tests: 75 passed; frontend production build passed.
- All 127 tests across the seven focused backend suites passed in the latest verification run against isolated local PostgreSQL.
- Payment creation also checks the current broker identity and referral code against the unpaid order snapshot. Replacing a valid code with another code at the same price requires refreshing the snapshot, preventing payment from retaining the previous agent's attribution. An HTTP regression test covers this case.
- Focused backend tests cover pricing defaults/validation, real PostgreSQL admin authorization and save/reload, no-code pricing, repeated/replaced/removed/invalid codes, checkout price changes, integer-paise gateway amounts, frozen payment resumption, payment signatures/webhooks and referral commissions. External gateway calls use FakeRazorpayGateway; tests clear all configured Razorpay credentials.
- Repository lint was run and reports 10,708 Prettier formatting errors across the repository. ESLint with only the Prettier rule disabled passed for the changed payment service and integration test. Unrelated files were not reformatted.
- The initial full backend run was stopped after unconfigured-test-database failures; the relevant suites were rerun against isolated local PostgreSQL. This is not a claim that every backend test passes.
- Browser interaction and an actual Razorpay test-account transaction have not been manually verified. The checkout/payment flow was exercised through HTTP tests and the fake provider.

To rerun focused tests, set TEST_DATABASE_URL to a dedicated migrated loopback PostgreSQL database ending in _test or _tests (these existing suites delete fixture data), then run from backend:

```powershell
npx jest --runInBand tests/agent-discount.integration.test.ts tests/commerce.test.ts tests/razorpay-security.test.ts tests/dynamic-pricing.integration.test.ts tests/dynamic-pricing.test.ts tests/checkout-contract.test.ts tests/admin-auth.test.ts
```
