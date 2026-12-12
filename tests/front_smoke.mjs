// Test front en CI : ouvre l’app, exécute runTests(), échoue si un test casse.
// Outil de CI uniquement : l’application elle-même reste sans dépendance.
import { chromium } from 'playwright';

const browser = await chromium.launch();
const page = await browser.newPage();
const pageErrors = [];
page.on('pageerror', (error) => pageErrors.push(String(error)));

await page.goto('http://localhost:8000/', { waitUntil: 'networkidle' });
const result = await page.evaluate(async () => {
  const { runTests } = await import('/js/tests.js');
  return runTests();
});
await browser.close();

const failures = (result.results || []).filter((test) => !test.ok);
console.log(`${result.passed} réussis, ${result.failed} échoués`);
for (const failure of failures) console.error('-', failure.name, failure.error);
if (pageErrors.length) console.error('Erreurs de page :', pageErrors);
if ((result.failed || 0) > 0 || pageErrors.length) process.exit(1);
