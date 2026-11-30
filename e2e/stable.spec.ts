import { test, expect } from '@playwright/test';
import { login, loginAndExpectInventory } from './helpers';

test.describe('Stable checks', () => {
  test('standard user can log in', async ({ page }) => {
    await loginAndExpectInventory(page);
    await expect(page.locator('.inventory_item').first()).toBeVisible();
  });

  test('locked out user sees an error message', async ({ page }) => {
    await login(page, 'locked_out_user');
    await expect(page.locator('[data-test="error"]')).toContainText('locked out');
  });

  test('item can be added to the cart', async ({ page }) => {
    await loginAndExpectInventory(page);
    await page.locator('[data-test="add-to-cart-sauce-labs-backpack"]').click();
    await expect(page.locator('.shopping_cart_badge')).toHaveText('1');
  });

  test('item can be removed from the cart', async ({ page }) => {
    await loginAndExpectInventory(page);
    await page.locator('[data-test="add-to-cart-sauce-labs-backpack"]').click();
    await page.locator('[data-test="remove-sauce-labs-backpack"]').click();
    await expect(page.locator('.shopping_cart_badge')).toHaveCount(0);
  });

  test('products can be sorted by price low to high', async ({ page }) => {
    await loginAndExpectInventory(page);
    await page.locator('[data-test="product-sort-container"]').selectOption('lohi');
    await expect(page.locator('.inventory_item_price').first()).toHaveText('$7.99');
  });

  test('checkout completes with valid details', async ({ page }) => {
    await loginAndExpectInventory(page);
    await page.locator('[data-test="add-to-cart-sauce-labs-backpack"]').click();
    await page.locator('.shopping_cart_link').click();
    await page.locator('[data-test="checkout"]').click();
    await page.locator('[data-test="firstName"]').fill('Asha');
    await page.locator('[data-test="lastName"]').fill('Kumar');
    await page.locator('[data-test="postalCode"]').fill('641601');
    await page.locator('[data-test="continue"]').click();
    await page.locator('[data-test="finish"]').click();
    await expect(page.locator('.complete-header')).toHaveText('Thank you for your order!');
  });
});
