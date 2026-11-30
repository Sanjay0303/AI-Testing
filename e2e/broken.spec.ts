import { test, expect } from '@playwright/test';
import { login, loginAndExpectInventory } from './helpers';

// These tests fail on purpose so the triage tool has real failures to classify.
// The expected root cause for each one is kept OUTSIDE this file (eval/expected.json)
// so it can never leak into the prompt.
test.describe('Checks that are expected to fail', () => {
  test('user signs in with the login button', async ({ page }) => {
    await page.goto('/');
    await page.locator('#user-name').fill('standard_user');
    await page.locator('#password').fill('secret_sauce');
    await page.locator('#login-btn').click();
    await expect(page).toHaveURL(/inventory\.html/);
  });

  test('user with saved credentials reaches the inventory page', async ({ page }) => {
    await login(page, 'standard_user', 'wrong_password');
    await expect(page).toHaveURL(/inventory\.html/);
  });

  test('inventory page opens right after login', async ({ page }) => {
    await login(page, 'performance_glitch_user');
    await expect(page.locator('.inventory_list')).toBeVisible({ timeout: 1_000 });
  });

  test('prices sort low to high for the problem user', async ({ page }) => {
    await login(page, 'problem_user');
    await expect(page).toHaveURL(/inventory\.html/);
    await page.locator('[data-test="product-sort-container"]').selectOption('lohi');
    await expect(page.locator('.inventory_item_price').first()).toHaveText('$7.99');
  });

  test('login page loads from the staging address', async ({ page }) => {
    await page.goto('https://saucedemo-staging.invalid/');
    await expect(page.locator('#login-button')).toBeVisible();
  });
});
