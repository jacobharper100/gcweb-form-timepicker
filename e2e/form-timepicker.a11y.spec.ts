import AxeBuilder from '@axe-core/playwright';
import {expect, Page, test} from '@playwright/test';

// Accessibility tests for <app-form-timepicker> on the demo page (GCWeb theme, English and French).
// Automated scans (axe-core) cover WCAG 2.2 A/AA rules; the other tests cover what axe can't see:
// keyboard operation, focus handling, names/states as exposed to assistive tech, and reflow.

const LABEL = 'Scheduled Vibe Coding Time';
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

async function load(page: Page, query = '') {
  await page.goto('/' + query);
  await page.waitForLoadState('networkidle'); // GCWeb's stylesheet and fonts.
  await expect(page.getByRole('group', {name: LABEL})).toBeVisible();
}

/** Scans the component and the dropdown (which renders in the CDK overlay container). */
async function expectNoViolations(page: Page) {
  const results = await new AxeBuilder({page})
    .include('app-form-timepicker')
    .include('.cdk-overlay-container')
    .withTags(WCAG_TAGS)
    .analyze();
  const summary = results.violations.map(v => `${v.id}: ${v.help} (${v.nodes.map(n => n.target).join(', ')})`);
  expect(summary).toEqual([]);
}

const field = (page: Page) => page.getByRole('group', {name: LABEL});
const hours = (page: Page) => field(page).getByRole('spinbutton', {name: 'Hours'});
const minutes = (page: Page) => field(page).getByRole('spinbutton', {name: 'Minutes'});
const toggle = (page: Page) => field(page).getByRole('button', {name: 'Choose time'});
const dialog = (page: Page) => page.getByRole('dialog', {name: 'Choose time'});
/** Tabs into the field from the language toggle, the focusable element just before it. */
async function tabIntoField(page: Page) {
  await page.getByRole('button', {name: 'Français'}).focus();
  await page.keyboard.press('Tab');
}
const hourOption = (page: Page, name: string) =>
  dialog(page).getByRole('group', {name: 'Hours'}).getByRole('button', {name, exact: true});
const minuteOption = (page: Page, name: string) =>
  dialog(page).getByRole('group', {name: 'Minutes'}).getByRole('button', {name, exact: true});

test.describe('axe scans', () => {
  test('closed', async ({page}) => {
    await load(page);
    await expectNoViolations(page);
  });

  test('segment focused', async ({page}) => {
    await load(page);
    await hours(page).focus();
    await expectNoViolations(page);
  });

  test('dropdown open', async ({page}) => {
    await load(page);
    await toggle(page).click();
    await expect(dialog(page)).toBeVisible();
    await expectNoViolations(page);
  });

  test('filled in', async ({page}) => {
    await load(page);
    await hours(page).focus();
    await page.keyboard.type('1745');
    await expect(minutes(page)).toHaveAttribute('aria-valuetext', '45');
    await expectNoViolations(page);
  });

  test('disabled', async ({page}) => {
    await load(page, '?disabled');
    await expectNoViolations(page);
  });
});

test.describe('names, roles and states', () => {
  test('the label names the field group', async ({page}) => {
    await load(page);
    await expect(field(page)).toHaveAttribute('aria-labelledby', /.+/);
    await expect(page.getByText(LABEL)).toBeVisible();
  });

  test('starts empty, shown as --:-- and announced as empty', async ({page}) => {
    await load(page);
    await expect(field(page)).toContainText('--:--');
    for (const segment of [hours(page), minutes(page)]) {
      await expect(segment).toHaveAttribute('aria-valuetext', 'empty');
      await expect(segment).not.toHaveAttribute('aria-valuenow');
    }
  });

  test('segments are spinbuttons with range and value', async ({page}) => {
    await load(page);
    await expect(hours(page)).toHaveAttribute('aria-valuemin', '0');
    await expect(hours(page)).toHaveAttribute('aria-valuemax', '23');
    await expect(minutes(page)).toHaveAttribute('aria-valuemax', '59');
    await hours(page).focus();
    await page.keyboard.type('0900');
    await expect(hours(page)).toHaveAttribute('aria-valuenow', '9');
    await expect(hours(page)).toHaveAttribute('aria-valuetext', '09');
    await expect(minutes(page)).toHaveAttribute('aria-valuenow', '0');
  });

  test('toggle exposes popup type and expanded state', async ({page}) => {
    await load(page);
    await expect(toggle(page)).toHaveAttribute('aria-haspopup', 'dialog');
    await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
    await toggle(page).click();
    await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
  });

  test('dropdown options are grouped, named and expose the selection', async ({page}) => {
    await load(page);
    await toggle(page).click();
    const hourGroup = dialog(page).getByRole('group', {name: 'Hours'});
    const minuteGroup = dialog(page).getByRole('group', {name: 'Minutes'});
    await expect(hourGroup.getByRole('button')).toHaveCount(24);
    await expect(minuteGroup.getByRole('button')).toHaveCount(60);
    await expect(dialog(page).getByRole('button', {pressed: true})).toHaveCount(0); // Nothing selected yet.
    await page.keyboard.press('Escape');
    await hours(page).focus();
    await page.keyboard.type('0900');
    await toggle(page).click();
    await expect(hourGroup.getByRole('button', {pressed: true})).toHaveText('09');
    await expect(minuteGroup.getByRole('button', {pressed: true})).toHaveText('00');
    await expect(dialog(page)).not.toContainText(/AM|PM/i);
  });

  test('disabled state is exposed and the segments leave the Tab order', async ({page}) => {
    await load(page, '?disabled');
    await expect(field(page)).toHaveAttribute('aria-disabled', 'true');
    await expect(hours(page)).toHaveAttribute('aria-disabled', 'true');
    await expect(toggle(page)).toBeDisabled();
    await tabIntoField(page);
    await expect(hours(page)).not.toBeFocused();
  });
});

test.describe('keyboard', () => {
  test('Tab order is hours, minutes, toggle', async ({page}) => {
    await load(page);
    await tabIntoField(page);
    await expect(hours(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(minutes(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(toggle(page)).toBeFocused();
  });

  test('a time can be entered with the keyboard alone', async ({page}) => {
    await load(page);
    await tabIntoField(page);
    await page.keyboard.type('1745');
    await expect(hours(page)).toHaveAttribute('aria-valuenow', '17');
    await expect(minutes(page)).toHaveAttribute('aria-valuenow', '45');
    await page.keyboard.press('ArrowUp');
    await expect(minutes(page)).toHaveAttribute('aria-valuenow', '46');
  });

  test('the dropdown can be used with the keyboard alone', async ({page}) => {
    await load(page);
    await hours(page).focus();
    await page.keyboard.press('Alt+ArrowDown');
    await expect(dialog(page)).toBeVisible();
    // With nothing selected, focus starts on the first hour; arrows move within a column, Tab to the next column.
    await expect(hourOption(page, '00')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(minuteOption(page, '00')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toBeHidden();
    await expect(hours(page)).toBeFocused();
    await expect(hours(page)).toHaveAttribute('aria-valuenow', '1');
    await expect(minutes(page)).toHaveAttribute('aria-valuenow', '2');
    // Reopening focuses the selected hour.
    await page.keyboard.press('Alt+ArrowDown');
    await expect(hourOption(page, '01')).toBeFocused();
  });

  test('Escape closes the dropdown and returns focus to the field', async ({page}) => {
    await load(page);
    await toggle(page).click();
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await expect(hours(page)).toBeFocused();
  });

  test('tabbing out of the dropdown closes it', async ({page}) => {
    await load(page);
    await toggle(page).click();
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Tab'); // Hours column → minutes column.
    await page.keyboard.press('Tab'); // Out of the dropdown.
    await expect(dialog(page)).toBeHidden();
  });

  test('clicking the label moves focus into the field', async ({page}) => {
    await load(page);
    await page.getByText(LABEL).click();
    await expect(hours(page)).toBeFocused();
  });
});

test.describe('visible focus', () => {
  test('the focused segment and the field are highlighted', async ({page}) => {
    await load(page);
    const before = await field(page).evaluate(e => getComputedStyle(e).boxShadow);
    await tabIntoField(page);
    await expect(hours(page)).toBeFocused();
    expect(await hours(page).evaluate(e => getComputedStyle(e).backgroundColor)).toBe('rgb(38, 55, 74)');
    expect(await field(page).evaluate(e => getComputedStyle(e).boxShadow)).not.toBe(before);
  });

  test('the toggle and dropdown options show a focus outline', async ({page}) => {
    await load(page);
    await minutes(page).focus();
    await page.keyboard.press('Tab');
    expect(await toggle(page).evaluate(e => getComputedStyle(e).outlineStyle)).toBe('solid');
    await page.keyboard.press('Enter');
    await expect(hourOption(page, '00')).toBeFocused();
    await page.keyboard.press('ArrowDown'); // Keyboard focus, so :focus-visible applies.
    await expect(hourOption(page, '01')).toBeFocused();
    expect(await hourOption(page, '01').evaluate(e => getComputedStyle(e).outlineStyle)).toBe('solid');
  });
});

test.describe('reflow (WCAG 1.4.10)', () => {
  test.use({viewport: {width: 320, height: 480}});

  test('fits a 320px-wide viewport, dropdown included', async ({page}) => {
    await load(page);
    await toggle(page).click();
    await expect(dialog(page)).toBeVisible();
    const box = (await dialog(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
});

test.describe('French', () => {
  const FR = {label: 'Heure prévue pour le vibe coding', hours: 'Heures', minutes: 'Minutes', choose: "Choisir l'heure"};
  const frField = (page: Page) => page.getByRole('group', {name: FR.label});
  const frDialog = (page: Page) => page.getByRole('dialog', {name: FR.choose});

  async function loadFr(page: Page, query = '') {
    await page.goto('/?lang=fr' + query);
    await page.waitForLoadState('networkidle');
    await expect(frField(page)).toBeVisible();
  }

  test('page language is French', async ({page}) => {
    await loadFr(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  });

  test('field, segments and toggle have French names', async ({page}) => {
    await loadFr(page);
    await expect(frField(page).getByRole('spinbutton', {name: FR.hours})).toBeVisible();
    await expect(frField(page).getByRole('spinbutton', {name: FR.minutes})).toBeVisible();
    await expect(frField(page).getByRole('button', {name: FR.choose})).toBeVisible();
  });

  test('empty segments read "vide"', async ({page}) => {
    await loadFr(page);
    const hoursFr = frField(page).getByRole('spinbutton', {name: FR.hours});
    await expect(hoursFr).toHaveAttribute('aria-valuetext', 'vide');
    await hoursFr.press('9');
    await expect(hoursFr).toHaveAttribute('aria-valuetext', '09');
    await hoursFr.press('Backspace');
    await expect(hoursFr).toHaveAttribute('aria-valuetext', 'vide');
  });

  test('dropdown has French names', async ({page}) => {
    await loadFr(page);
    await frField(page).getByRole('button', {name: FR.choose}).click();
    await expect(frDialog(page).getByRole('group', {name: FR.hours}).getByRole('button')).toHaveCount(24);
    await expect(frDialog(page).getByRole('group', {name: FR.minutes}).getByRole('button')).toHaveCount(60);
  });

  test('axe: closed', async ({page}) => {
    await loadFr(page);
    await expectNoViolations(page);
  });

  test('axe: dropdown open', async ({page}) => {
    await loadFr(page);
    await frField(page).getByRole('button', {name: FR.choose}).click();
    await expect(frDialog(page)).toBeVisible();
    await expectNoViolations(page);
  });

  test('axe: disabled', async ({page}) => {
    await loadFr(page, '&disabled');
    await expectNoViolations(page);
  });

  test('switching language updates the page language and the component, keeping the value', async ({page}) => {
    await load(page);
    await hours(page).focus();
    await page.keyboard.type('1745');
    await page.getByRole('button', {name: 'Français'}).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    const hoursFr = frField(page).getByRole('spinbutton', {name: FR.hours});
    await expect(hoursFr).toHaveAttribute('aria-valuenow', '17');
    await page.getByRole('button', {name: 'English'}).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(hours(page)).toHaveAttribute('aria-valuenow', '17');
  });

  test('the language toggle marks its own language', async ({page}) => {
    await load(page);
    await expect(page.getByRole('button', {name: 'Français'})).toHaveAttribute('lang', 'fr');
    await page.getByRole('button', {name: 'Français'}).click();
    await expect(page.getByRole('button', {name: 'English'})).toHaveAttribute('lang', 'en');
  });
});
