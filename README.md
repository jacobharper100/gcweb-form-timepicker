# `app-form-timepicker`: a 24-hour time input for GCWeb

An Angular replacement for `<input type="time">` that is always 24-hour, whatever the browser's locale.
It is styled with the GCWeb (Canada.ca) theme and doesn't depend on `@angular/animations`.

![Scheduled Vibe Coding Time field with its dropdown open](docs/screenshot.png)

## Adding it to an app

Copy `src/lib/form-timepicker/` into your app. The folder has no other files from this repo as dependencies.
The app needs:

| Requirement | Why |
| --- | --- |
| GCWeb theme CSS, loaded globally | Base look of the `form-group`, `label` and `form-control` |
| `@angular/cdk` (installed with Angular Material) | Positions the dropdown |
| `@ngx-translate/core`, with `provideTranslateService` | Translates the label |
| `@angular/forms` | `FormControl` |

The `.spec.ts` file in the folder is the component's unit test suite. Keep it if your app runs Angular unit tests.

## Usage

```ts
import {FormTimepickerComponent} from './form-timepicker/form-timepicker.component';

@Component({
  imports: [FormTimepickerComponent],
  template: `<app-form-timepicker [control]="form.get('scheduledTime')" [label]="'form.scheduledTime'"/>`,
})
export class MyForm {
  readonly form = new FormGroup({
    scheduledTime: new FormControl<string | null>('09:00'),
  });
}
```

### Inputs

| Input | Type | |
| --- | --- | --- |
| `control` | `AbstractControl<string \| null> \| null` | **Required.** Holds the time as `"HH:mm"`. Pass `form.get('name')` or a `FormControl` |
| `label` | `string` | **Required.** ngx-translate key for the label, e.g. `[label]="'form.scheduledTime'"` or `label="form.scheduledTime"` |

If `form.get()` returns `null`, usually because of a mistyped control name, the component throws an error that says so.

### Behaviour

- **Value:** the component writes `"HH:mm"`, or `null` while the field is empty or only half filled, like the native input.
  On read it accepts `"HH:mm"` or `"HH:mm:ss"` (seconds are dropped). Anything else shows as empty (`--:--`).
- **Form state:** it follows the control's changes made from outside, including `setValue`, `disable()` and `enable()`.
  It marks the control dirty on edit and touched when focus leaves the component. It adds no validators,
  so it never shows an error on its own. To disable it, disable the control.
- **Width:** it is as wide as its label, and the field stretches to match.

### Keyboard

| Where | Key | Action |
| --- | --- | --- |
| Hours / minutes | `0`–`9` | Types the value: `7` → 07, `1` then `3` → 13. Hours move on to minutes automatically |
| | `↑` / `↓` | Next / previous value, wrapping (23 → 00) |
| | `←` / `→`, or `:` | Switch between hours and minutes |
| | `Backspace` / `Delete` | Clear the field |
| | `Alt+↓` | Open the dropdown |
| Dropdown | `↑` / `↓` | Move within a column |
| | `Tab` | Move between columns, then out (which closes the dropdown) |
| | `Enter` / `Space` | Pick. Picking the minute closes the dropdown |
| | `Esc` | Close and return focus to the hours |

### Languages (English / French)

- **Label:** translated through your app's ngx-translate files, like the rest of the page.
- **Component's own text:** the screen-reader text ("Hours"/"Heures", "Minutes", "Choose time"/"Choisir l'heure",
  "empty"/"vide") is built into the component, so your app needs no extra keys.
- **Choosing the language:** it follows ngx-translate's current language live. `fr`, `fr-CA` and other French codes get French,
  and anything else gets English.
- **Page language:** set `<html lang>` when you switch language. Screen readers pick their voice from it, and the component doesn't
  set it.

### Methods

`focus()` focuses the hours field. `open()` and `close()` show and hide the dropdown.

## Accessibility

- **Structure:** a labelled `group`, holding two `spinbutton`s (Hours, Minutes) with their value and range, and a toggle with
  `aria-haspopup="dialog"` and `aria-expanded`.
- **Dropdown:** a named `dialog` with two button groups (Hours, Minutes). `aria-pressed` marks the selected values, and each column is a single Tab stop.
- **Visible focus:** every focused part is highlighted. Disabled state is exposed with `aria-disabled` and removes the field from the Tab order.
- **Automated checks:** the Playwright tests below run axe-core against WCAG 2.2 A/AA in the closed, focused, open, empty and disabled states,
  in both English and French. They also test keyboard use, focus handling, language switching and reflow at 320px.

## Limitations

- **No seconds** and **no min/max range**.
- **Right-to-left layouts:** `←` / `→` don't swap direction.
- **Outside clicks:** clicking outside closes the dropdown only if the click lands inside `<body>`. Very short pages need
  `body { min-height: 100vh }` (this is how Angular's CDK detects outside clicks).

## Developing

```bash
npm install
npm start          # demo at http://localhost:4200 (?lang=fr for French, ?disabled for the disabled state)
npm test           # unit tests (Vitest)
npm run e2e        # accessibility tests (Playwright + axe-core); starts the dev server itself
```

The first time you run the e2e tests, install the browser with `npx playwright install chromium`. The e2e tests load the
GCWeb stylesheet from `wet-boew.github.io`, so they need network access.

| Path | What |
| --- | --- |
| `src/lib/form-timepicker/` | The component and its unit tests |
| `e2e/form-timepicker.a11y.spec.ts` | Accessibility tests |
| `src/app/` | Demo page |
