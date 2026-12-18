// Run after a production build with Vite preview on port 3027.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('../../backend/node_modules/playwright-core');
const origin = process.env.INDEXING_TEST_ORIGIN || 'http://127.0.0.1:3027';
const domain = 'https://agreementprint.in';
const routes = ['/privacy-policy', '/terms-and-conditions', '/refund-policy', '/delivery-policy', '/about-us', '/contact-us'];
(async () => {
  const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/api/**', r => r.fulfill({status: 401, contentType: 'application/json', body: JSON.stringify({success:false, message:'Local test: signed out'})}));
    await page.goto(origin);
    await page.locator('.header').waitFor();
    const metadata = () => page.evaluate(() => ({robots: document.querySelector('meta[name="robots"]').content, canonical: document.querySelector('link[rel="canonical"]')?.href}));
    assert.deepEqual(await metadata(), {robots:'index, follow', canonical:domain+'/'});
    for (const label of ['Home', 'How It Works', 'Rental Agreement', 'Lease Agreement']) {
      const link = page.getByRole('navigation', {name:'Main navigation'}).getByText(label, {exact:true});
      const href = await link.getAttribute('href');
      await link.click();
      assert.equal(new URL(page.url()).hash, href.slice(1));
      assert.equal(await page.locator(href.slice(1)).count(), 1);
      assert.equal((await metadata()).canonical, domain+'/');
    }
    for (const route of routes) {
      await page.locator(`footer a[href="${route}"]`).click();
      await page.locator('.legal-page h1').waitFor();
      assert.deepEqual(await metadata(), {robots:'noindex, follow', canonical:domain+route});
      assert.equal(await page.locator('.legal-draft').count(), 1);
      await page.reload();
      await page.locator('.legal-page h1').waitFor();
      assert.equal((await metadata()).canonical, domain+route);
    }
    await page.getByRole('navigation', {name:'Main navigation'}).getByRole('link', {name:'Home',exact:true}).click();
    await page.locator('#home').waitFor();
    assert.deepEqual(await metadata(), {robots:'index, follow', canonical:domain+'/'});
    await page.getByRole('button', {name:'Login',exact:true}).click();
    await page.waitForURL('**/customer/login');
    assert.deepEqual(await metadata(), {robots:'noindex, follow', canonical:undefined});
    await page.goto(origin);
    await page.locator('.header-cta').click();
    assert.equal(new URL(page.url()).hash, '#agreements');
    await page.getByRole('link', {name:'Rent Receipt',exact:true}).click();
    await page.waitForURL('**/customer/login?next=*');
    assert.equal(new URL(page.url()).searchParams.get('next'), '/customer/rent-receipts');
    await page.goto(origin+'/unconfirmed-url');
    await page.getByRole('heading', {name:'Page not found'}).waitFor();
    assert.equal((await metadata()).robots, 'noindex, follow');
    const xmlResponse = await page.request.get(origin+'/sitemap.xml');
    assert.equal(xmlResponse.status(),200);
    assert.match(xmlResponse.headers()['content-type'], /xml/);
    const xml = await xmlResponse.text();
    const parsed = await page.evaluate(text => {
      const doc = new DOMParser().parseFromString(text, 'application/xml');
      return {errors:doc.querySelectorAll('parsererror').length, namespace:doc.documentElement.namespaceURI, urls:[...doc.querySelectorAll('loc')].map(n=>n.textContent)};
    }, xml);
    assert.deepEqual(parsed,{errors:0,namespace:'http://www.sitemaps.org/schemas/sitemap/0.9',urls:[domain+'/']});
    const robots = await page.request.get(origin+'/robots.txt');
    assert.match(robots.headers()['content-type'],/text\/plain/);
    assert.match(await robots.text(), /Sitemap: https:\/\/agreementprint.in\/sitemap.xml/);
    const redirects = fs.readFileSync(path.join(__dirname,'../public/_redirects'),'utf8').split(/\r?\n/).filter(l=>l && !l.startsWith('#')).map(l=>l.split(/\s+/));
    const expected = {'/how-it-works':'/#how-it-works','/rental-agreement':'/#agreements','/lease-agreement':'/#agreements','/about':'/about-us','/terms':'/terms-and-conditions','/order':'/#agreements'};
    assert.equal(redirects.length,12);
    for (const [from,to] of Object.entries(expected)) for (const suffix of ['', '/']) assert.deepEqual(redirects.find(r=>r[0]===from+suffix),[from+suffix,to,'301']);
    // Vite does not execute Pages redirects. Visit both configured order
    // destinations to verify the public entry point without an authenticated session.
    for (const source of ['/order', '/order/']) {
      const destination = redirects.find(r=>r[0]===source)[1];
      await page.goto(origin+destination);
      await page.locator('#agreements').getByRole('heading', {name:'Choose the Agreement You Need'}).waitFor();
      assert.equal(new URL(page.url()).pathname, '/');
      assert.equal(new URL(page.url()).hash, '#agreements');
      assert.equal(await page.locator('.header-cta').getAttribute('href'), destination);
      assert.deepEqual(await metadata(), {robots:'index, follow', canonical:domain+'/'});
    }
    for (const file of ['_redirects','robots.txt','sitemap.xml']) assert.equal(fs.readFileSync(path.join(__dirname,'../public',file),'utf8'),fs.readFileSync(path.join(__dirname,'../dist',file),'utf8'));
    assert.equal(fs.existsSync(path.join(__dirname,'../dist/404.html')),false);
    assert.deepEqual(errors,[]);
    console.log('PASS: anchors, six footer routes/reloads, metadata transitions, login, creation link, rent receipt, unknown route, XML, static crawler responses, 12 redirect declarations and build assets. Cloudflare edge redirects require post-approval deployment verification.');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
