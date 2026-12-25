import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('security headers and accessibility', () => {
  test('CSP and security headers are applied without CSP console errors', async ({ page }) => {
    const cspErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error' && /content security policy/i.test(msg.text())) cspErrors.push(msg.text());
    });
    const response = await page.goto('/admin');
    expect(response?.status()).toBe(200);
    const headers = response.headers();
    expect(headers['content-security-policy']).toContain("script-src 'self' 'unsafe-inline' https://telegram.org");
    expect(headers['content-security-policy']).toContain("object-src 'none'");
    expect(headers['content-security-policy']).toContain('frame-ancestors');
    expect(headers['strict-transport-security']).toContain('max-age=');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['permissions-policy']).toContain('camera=()');
    expect(headers['x-powered-by']).toBeUndefined();
    await page.waitForSelector('.login-card');
    await page.waitForTimeout(200);
    expect(cspErrors).toEqual([]);
  });

  test('axe accessibility scan on the admin entry screen', async ({ page }) => {
    await page.goto('/admin');
    await page.waitForSelector('.login-card');
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    const summary = results.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.map((n) => n.target.join(' ')).slice(0, 3),
    }));
    expect(summary, JSON.stringify(summary, null, 2)).toEqual([]);
  });
});
