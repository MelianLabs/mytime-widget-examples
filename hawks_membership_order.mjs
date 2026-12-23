// Records book_classes_order/index.html on sandbox HAWKs Crescenta Valley (796): one child, a class series and
// that class's installment membership on ONE order; the classes are covered by the membership (buy and apply).
// Run from the mytime-widget-examples repo root with a static server on :8090 serving the repo:
//   python3 -m http.server 8090 &   (from the repo root)
//   DEMO_EMAIL=... DEMO_PASSWORD=... RECORD_DIR=out node hawks_membership_order.mjs
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const env = (n, f) => process.env[n] || f;
const PAGE_URL = env('PAGE_URL', 'http://localhost:8090/book_classes_order/index.html');
const BASE_URL = 'https://sandbox.mytime.com';
const COMPANY_ID = '796', LOCATION_ID = '1599', CLASS_ID = '3630', TEMPLATE_ID = 1976;
const EMAIL = env('DEMO_EMAIL'), PASSWORD = env('DEMO_PASSWORD');
const RECORD_DIR = env('RECORD_DIR', 'out');
const playwrightPath = process.env.PLAYWRIGHT_PATH;
const { chromium, selectors } = await import(playwrightPath ? pathToFileURL(`${playwrightPath}/index.mjs`).href : 'playwright');
selectors.setTestIdAttribute('data-test');
const viewport = { width: 1280, height: 860 };
const browser = await chromium.launch({ headless: true, slowMo: 120 });
const context = await browser.newContext({ viewport, recordVideo: { dir: RECORD_DIR, size: viewport } });
const page = await context.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));
const wait = (ms) => page.waitForTimeout(ms);
// On-screen caption bar (bottom of the page), kept across React re-renders.
const caption = async (text, ms = 4500) => {
  await page.evaluate((t) => {
    let el = document.getElementById('demo-caption');
    if (!el) {
      el = document.createElement('div'); el.id = 'demo-caption';
      el.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99999;background:rgba(17,24,39,.92);color:#fff;' +
        'font:500 22px/1.35 system-ui,sans-serif;padding:16px 28px;text-align:center';
      document.body.appendChild(el);
    }
    el.textContent = t;
  }, text);
  await wait(ms);
};
try {
  const q = new URLSearchParams({ base_url: BASE_URL, company_id: COMPANY_ID, location_id: LOCATION_ID, email: EMAIL,
    password: PASSWORD, class_ids: CLASS_ID, fee_name: 'none' });
  await page.goto(`${PAGE_URL}?${q}`);
  await page.getByTestId('sign-in').waitFor();
  await caption('HAWKs Crescenta Valley (MyTime sandbox copy). A parent books a 3-day camp and its payment-plan membership on ONE order.', 6000);
  await page.getByTestId('sign-in').click();
  const child = page.getByTestId('child-Mia');
  await child.waitFor({ timeout: 30000 });
  await caption('The camp: 3 sessions at $135 each. The membership: $202.50 a month for 2 months, and it includes 3 camp days.', 6000);
  await child.locator('label', { hasText: '– all 3 sessions' }).first().locator('input').check();
  await wait(1200);
  await page.getByTestId(`add-membership-Mia-${TEMPLATE_ID}`).check();
  await caption('Mia gets the whole series plus the membership. Both go in one POST /orders: lines[] and memberships[].', 5500);
  await page.getByTestId('create-order').click();
  await page.getByTestId('order-items').waitFor({ timeout: 30000 });
  await page.getByTestId('order-items').scrollIntoViewIfNeeded();
  const balance = await page.getByTestId('balance').innerText();
  assert.equal(balance, '$202.50', `balance should be the first installment, got ${balance}`);
  await caption('The 3 camp days are covered by the membership, so each costs $0. Balance due = the first installment, $202.50. No no_pay needed.', 8000);
  if (process.env.DRY_RUN) { await page.screenshot({ path: `${RECORD_DIR}/dry-order.png` }); console.log('DRY_RUN: stopped before card/pay'); }
  else {
  const frame = page.frameLocator('[data-test="card-element"] iframe').first();
  await frame.locator('input[name="cardnumber"]').waitFor({ timeout: 30000 });
  await caption('Pay with a saved card (Stripe test card).', 2500);
  await frame.locator('input[name="cardnumber"]').pressSequentially('4242424242424242', { delay: 40 });
  await frame.locator('input[name="exp-date"]').pressSequentially('1230');
  await frame.locator('input[name="cvc"]').pressSequentially('123');
  await page.getByTestId('save-card').click();
  await page.getByTestId('card-4242').waitFor({ timeout: 60000 });
  await page.getByTestId('card-4242').check();
  await wait(1200);
  await page.getByTestId('pay').click();
  await page.getByTestId('confirmation').waitFor({ timeout: 90000 });
  assert.equal(await page.getByTestId('ticket-status').innerText(), 'closed');
  await caption('Paid $202.50. The ticket is closed, Mia is booked on all 3 days at $0, and the membership is active.', 6000);
  // Show what MyTime recorded, read back through the API.
  const api = async (p, init = {}) => (await fetch(`${BASE_URL}/api/mkp/v1${p}`, { ...init,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(init.headers || {}) } })).json();
  const { user } = await api('/sessions', { method: 'POST', body: JSON.stringify({ email: EMAIL, password: PASSWORD, company_id: Number(COMPANY_ID) }) });
  const auth = { headers: { Authorization: user.authentication_token } };
  const { client_memberships: ms } = await api(`/user/client_memberships?company_id=${COMPANY_ID}`, auth);
  const m = ms.find((x) => x.membership_template_id === TEMPLATE_ID);
  assert.ok(m && m.status === 'active', 'membership active');
  const fmt = (d) => d.slice(0, 10);
  await caption(`In MyTime: membership "${m.name}" is active from ${fmt(m.start_date)}; the 2nd installment is charged automatically on ${fmt(m.next_charge_date)}.`, 8000);
  console.log(JSON.stringify({ balance, membership: { id: m.id, start: m.start_date, next: m.next_charge_date, end: m.end_date } }));
  }
} catch (e) {
  await page.screenshot({ path: `${RECORD_DIR}/failure.png`, fullPage: true });
  throw e;
} finally {
  await context.close(); await browser.close();
}
