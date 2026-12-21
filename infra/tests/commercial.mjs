import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const idPart = () => randomUUID().replaceAll("-", "");
const providerId = (prefix) => `${prefix}${idPart()}`;
const nowPlus = (seconds = 0) => new Date(Date.now() + seconds * 1000).toISOString();

async function configureProduct(admin, key, name, description) {
  return (await admin.query(
    "select public.configure_cribwise_product($1,$2,$3,true) as id",
    [key, name, description],
  )).rows[0].id;
}

async function configurePrice(admin, productId, providerPriceId, interval, terms) {
  return (await admin.query(
    `select public.configure_cribwise_price(
      $1,$2,1250,'GBP',$3,1,'terms-v1',$4,true) as id`,
    [productId, providerPriceId, interval, terms],
  )).rows[0].id;
}

async function webhook(admin, eventId, eventType, objectId, createdAt, payload) {
  return (await admin.query(
    `select public.apply_cribwise_payment_webhook(
      $1,$2,$3,$4,$5::jsonb) as result`,
    [eventId, eventType, objectId, createdAt, JSON.stringify(payload)],
  )).rows[0].result;
}

export async function commercialTests(t, { admin, alice, bob, anon, a, b }) {
  await t.test("catalog, private boundaries and authorized checkout records", async () => {
    const productId = await configureProduct(
      admin,
      `test-${idPart().slice(0, 20)}`,
      "Test one-time access",
      "Fixture product for commercial infrastructure tests.",
    );
    const priceId = await configurePrice(
      admin, productId, providerId("price_"), "one_time", "One payment; no renewal.",
    );
    await admin.query(
      "select public.configure_cribwise_product_capability($1,'premium.assistant',10,'month')",
      [productId],
    );
    await admin.query(
      "select public.configure_cribwise_usage_policy('premium.assistant',0,'month',10)",
    );
    assert.equal((await admin.query(
      "select count(*)::int as count from public.list_cribwise_commercial_catalog()",
    )).rows[0].count, 1);
    const catalog = (await alice.query(
      "select public.list_cribwise_commercial_catalog() as items",
    )).rows[0].items;
    const configuredPrice = catalog.find((item) => item.id === productId).prices[0];
    assert.equal(configuredPrice.id, priceId);
    assert.equal(configuredPrice.amountMinor, 1250);
    assert.equal(configuredPrice.termsVersion, "terms-v1");
    await assert.rejects(alice.query("select * from cribwise_commerce.products"), { code: "42501" });
    await assert.rejects(anon.query(
      `select public.create_cribwise_commerce_purchase($1,$2,'terms-v1',true,null)`,
      [priceId, randomUUID()],
    ), /permission denied for function create_cribwise_commerce_purchase/);
    await assert.rejects(alice.query(
      `select public.create_cribwise_commerce_purchase($1,$2,'terms-v1',false,null)`,
      [priceId, randomUUID()],
    ), /Purchase confirmation required/);

    const requestKey = randomUUID();
    const created = (await alice.query(
      `select public.create_cribwise_commerce_purchase($1,$2,'terms-v1',true,null) as purchase`,
      [priceId, requestKey],
    )).rows[0].purchase;
    assert.equal(created.status, "pending");
    assert.equal(created.amountMinor, 1250);
    const replay = (await alice.query(
      `select public.create_cribwise_commerce_purchase($1,$2,'terms-v1',true,null) as purchase`,
      [priceId, requestKey],
    )).rows[0].purchase;
    assert.equal(replay.purchaseId, created.purchaseId);
    const organizationId = (await admin.query(
      "select public.configure_cribwise_organization('Idempotency fixture',$1) as id",
      [a],
    )).rows[0].id;
    await assert.rejects(alice.query(
      `select public.create_cribwise_commerce_purchase($1,$2,'terms-v1',true,$3)`,
      [priceId, requestKey, organizationId],
    ), /Checkout idempotency conflict/);
    assert.equal((await bob.query(
      "select public.get_cribwise_purchase_status($1) as status",
      [created.purchaseId],
    )).rows[0].status, null);
    assert.equal((await alice.query(
      "select public.check_cribwise_capability('premium.assistant') as allowed",
    )).rows[0].allowed, false);
    await assert.rejects(alice.query(
      "select public.attach_cribwise_checkout_session($1,'cs_live_not-test')",
      [created.purchaseId],
    ), /Invalid checkout session/);
    return { productId, priceId, purchaseId: created.purchaseId };
  });

  await t.test("Stripe webhook events are idempotent, ordered and refund access", async () => {
    const product = (await admin.query(
      "select id from cribwise_commerce.products where product_key like 'test-%' order by created_at desc limit 1",
    )).rows[0].id;
    const price = (await admin.query(
      "select id from cribwise_commerce.prices where product_id=$1",
      [product],
    )).rows[0].id;
    const created = (await alice.query(
      `select public.create_cribwise_commerce_purchase($1,$2,'terms-v1',true,null) as purchase`,
      [price, randomUUID()],
    )).rows[0].purchase;
    const sessionId = providerId("cs_test_");
    const paymentIntent = providerId("pi_");
    await alice.query("select public.attach_cribwise_checkout_session($1,$2)", [
      created.purchaseId, sessionId,
    ]);
    const eventId = providerId("evt_");
    const eventAt = nowPlus(1);
    const completed = {
      sessionId,
      purchaseId: created.purchaseId,
      priceId: price,
      accountId: a,
      paymentStatus: "paid",
      paymentIntent,
    };
    assert.equal(await webhook(admin, eventId, "checkout.session.completed", sessionId, eventAt, completed),
      "processed");
    assert.equal(await webhook(admin, eventId, "checkout.session.completed", sessionId, eventAt, completed),
      "duplicate");
    assert.equal((await alice.query(
      "select public.check_cribwise_capability('premium.assistant') as allowed",
    )).rows[0].allowed, true);

    const refundId = providerId("evt_");
    assert.equal(await webhook(admin, refundId, "charge.refunded", providerId("ch_"), nowPlus(2), {
      paymentIntent,
      amountRefunded: 1250,
      chargeAmount: 1250,
    }), "processed");
    assert.equal((await alice.query(
      "select public.check_cribwise_capability('premium.assistant') as allowed",
    )).rows[0].allowed, false);
    assert.equal(await webhook(admin, providerId("evt_"), "checkout.session.completed",
      sessionId, eventAt, completed), "stale");
    assert.equal((await admin.query(
      "select status from cribwise_commerce.purchases where id=$1",
      [created.purchaseId],
    )).rows[0].status, "refunded");

    const failedPurchase = (await bob.query(
      `select public.create_cribwise_commerce_purchase($1,$2,'terms-v1',true,null) as purchase`,
      [price, randomUUID()],
    )).rows[0].purchase;
    const failedSession = providerId("cs_test_");
    await bob.query("select public.attach_cribwise_checkout_session($1,$2)", [
      failedPurchase.purchaseId, failedSession,
    ]);
    assert.equal(await webhook(admin, providerId("evt_"), "checkout.session.async_payment_failed",
      failedSession, nowPlus(3), {
        sessionId: failedSession,
        purchaseId: failedPurchase.purchaseId,
        priceId: price,
        accountId: b,
        paymentStatus: "unpaid",
        paymentIntent: null,
      }), "processed");
    assert.equal((await bob.query(
      "select public.get_cribwise_purchase_status($1) as status",
      [failedPurchase.purchaseId],
    )).rows[0].status.status, "failed");
    assert.equal((await bob.query(
      "select public.check_cribwise_capability('premium.assistant') as allowed",
    )).rows[0].allowed, false);
  });

  await t.test("organization access, subscription expiry and membership revocation", async () => {
    const productId = await configureProduct(
      admin, `org-${idPart().slice(0, 20)}`, "Test organization plan",
      "Fixture organization subscription.",
    );
    const priceId = await configurePrice(
      admin, productId, providerId("price_"), "month", "Renews monthly until canceled.",
    );
    await admin.query(
      "select public.configure_cribwise_product_capability($1,'premium.reporting',null,null)",
      [productId],
    );
    const organizationId = (await admin.query(
      "select public.configure_cribwise_organization('Commercial test household',$1) as id",
      [a],
    )).rows[0].id;
    await admin.query(
      "select public.set_cribwise_organization_member($1,$2,'member','active')",
      [organizationId, b],
    );
    await assert.rejects(bob.query(
      `select public.create_cribwise_commerce_purchase($1,$2,'terms-v1',true,$3)`,
      [priceId, randomUUID(), organizationId],
    ), /Organization purchase unavailable/);
    const purchase = (await alice.query(
      `select public.create_cribwise_commerce_purchase($1,$2,'terms-v1',true,$3) as purchase`,
      [priceId, randomUUID(), organizationId],
    )).rows[0].purchase;
    const sessionId = providerId("cs_test_");
    await alice.query("select public.attach_cribwise_checkout_session($1,$2)", [
      purchase.purchaseId, sessionId,
    ]);
    await webhook(admin, providerId("evt_"), "checkout.session.completed", sessionId, nowPlus(3), {
      sessionId,
      purchaseId: purchase.purchaseId,
      priceId,
      accountId: a,
      paymentStatus: "paid",
      paymentIntent: null,
    });
    const subscriptionId = providerId("sub_");
    const activePayload = {
      subscriptionId,
      purchaseId: purchase.purchaseId,
      customerId: providerId("cus_"),
      status: "active",
      currentPeriodStart: nowPlus(-1),
      currentPeriodEnd: nowPlus(30 * 86400),
      cancelAtPeriodEnd: false,
    };
    assert.equal(await webhook(admin, providerId("evt_"), "customer.subscription.updated",
      subscriptionId, nowPlus(4), activePayload), "processed");
    assert.equal((await alice.query(
      "select public.check_cribwise_capability('premium.reporting',$1) as allowed",
      [organizationId],
    )).rows[0].allowed, true);
    assert.equal((await bob.query(
      "select public.check_cribwise_capability('premium.reporting',$1) as allowed",
      [organizationId],
    )).rows[0].allowed, true);
    await admin.query(
      "select public.set_cribwise_organization_member($1,$2,'member','revoked')",
      [organizationId, b],
    );
    assert.equal((await bob.query(
      "select public.check_cribwise_capability('premium.reporting',$1) as allowed",
      [organizationId],
    )).rows[0].allowed, false);
    assert.equal(await webhook(admin, providerId("evt_"), "customer.subscription.deleted",
      subscriptionId, nowPlus(5), { ...activePayload, status: "canceled" }), "processed");
    assert.equal((await alice.query(
      "select public.check_cribwise_capability('premium.reporting',$1) as allowed",
      [organizationId],
    )).rows[0].allowed, false);
    assert.equal(await webhook(admin, providerId("evt_"), "customer.subscription.updated",
      subscriptionId, nowPlus(4), activePayload), "stale");
  });

  await t.test("promotional expiry and concurrent usage reservation are enforced", async () => {
    const promo = (await admin.query(
      `select public.grant_cribwise_promotion(
        $1,null,'promotion.fixture',$2,'Expired test grant',$3,$4,null,null) as id`,
      [b, providerId("fixture-"), nowPlus(-2 * 86400), nowPlus(-86400)],
    )).rows[0].id;
    assert.ok(promo);
    assert.equal((await bob.query(
      "select public.check_cribwise_capability('promotion.fixture') as allowed",
    )).rows[0].allowed, false);
    assert.equal(await admin.query(
      "select public.revoke_cribwise_entitlement($1) as revoked", [promo],
    ).then((result) => result.rows[0].revoked), true);

    const productId = (await admin.query(
      "select id from cribwise_commerce.products where product_key like 'test-%' order by created_at desc limit 1",
    )).rows[0].id;
    const priceId = (await admin.query(
      "select id from cribwise_commerce.prices where product_id=$1",
      [productId],
    )).rows[0].id;
    const organizationId = (await admin.query(
      `select id from cribwise_commerce.organizations
       where name='Commercial test household' order by created_at desc limit 1`,
    )).rows[0].id;
    await admin.query(
      "select public.set_cribwise_organization_member($1,$2,'member','active')",
      [organizationId, b],
    );
    const purchase = (await alice.query(
      `select public.create_cribwise_commerce_purchase($1,$2,'terms-v1',true,$3) as purchase`,
      [priceId, randomUUID(), organizationId],
    )).rows[0].purchase;
    const sessionId = providerId("cs_test_");
    await alice.query("select public.attach_cribwise_checkout_session($1,$2)", [
      purchase.purchaseId, sessionId,
    ]);
    await webhook(admin, providerId("evt_"), "checkout.session.completed", sessionId, nowPlus(6), {
      sessionId,
      purchaseId: purchase.purchaseId,
      priceId,
      accountId: a,
      paymentStatus: "paid",
      paymentIntent: null,
    });

    const firstKey = randomUUID();
    const secondKey = randomUUID();
    const tryReserve = (client, units, key) => client.query(
      "select public.reserve_cribwise_usage('premium.assistant',$1,$2,$3) as reservation",
      [key, units, organizationId],
    );
    const race = await Promise.allSettled([
      tryReserve(alice, 6, firstKey),
      tryReserve(bob, 5, secondKey),
    ]);
    assert.equal(
      race.filter((result) => result.status === "fulfilled").length,
      1,
      race.filter((result) => result.status === "rejected").map((result) => result.reason.message).join("; "),
    );
    assert.equal(race.filter((result) => result.status === "rejected").length, 1);
    const rejected = race.find((result) => result.status === "rejected");
    assert.match(rejected.reason.message, /Usage allowance exceeded/);
    const reservationResult = race.find((result) => result.status === "fulfilled");
    const reservation = reservationResult.value.rows[0].reservation;
    const reservationOwner = reservationResult === race[0] ? alice : bob;
    assert.equal(reservation.status, "reserved");
    await reservationOwner.query("select public.finish_cribwise_usage($1,false)", [
      reservation.reservationId,
    ]);
    const retryKey = randomUUID();
    const fullAllowance = (await alice.query(
      "select public.reserve_cribwise_usage('premium.assistant',$1,10,$2) as reservation",
      [retryKey, organizationId],
    )).rows[0].reservation;
    assert.equal(fullAllowance.status, "reserved");
    assert.equal((await alice.query(
      "select public.finish_cribwise_usage($1,true) as status",
      [fullAllowance.reservationId],
    )).rows[0].status, "consumed");
    assert.equal((await alice.query(
      "select public.finish_cribwise_usage($1,true) as status",
      [fullAllowance.reservationId],
    )).rows[0].status, "consumed");
    assert.equal((await alice.query(
      "select public.reserve_cribwise_usage('premium.assistant',$1,10,$2) as reservation",
      [retryKey, organizationId],
    )).rows[0].reservation.status, "consumed");
    await assert.rejects(alice.query(
      "select public.reserve_cribwise_usage('premium.assistant',$1,1,$2)",
      [randomUUID(), organizationId],
    ), /Usage allowance exceeded/);
  });
}
