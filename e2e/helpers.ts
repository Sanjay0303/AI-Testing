import { type Page, expect } from '@playwright/test';

export async function login(page: Page, user = 'standard_user', password = 'secret_sauce') {
  await page.goto('/');
  await page.locator('#user-name').fill(user);
  await page.locator('#password').fill(password);
  await page.locator('#login-button').click();
}

export async function loginAndExpectInventory(page: Page) {
  await login(page);
  await expect(page).toHaveURL(/inventory\.html/);
}
