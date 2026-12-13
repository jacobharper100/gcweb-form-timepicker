import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from '@angular/core';
import {AbstractControl} from '@angular/forms';
import {CdkConnectedOverlay, ConnectedPosition} from '@angular/cdk/overlay';
import {TranslatePipe, TranslateService} from '@ngx-translate/core';

type Segment = 'hour' | 'minute';

const MAX: Record<Segment, number> = {hour: 23, minute: 59};
const POSITIONS: ConnectedPosition[] = [
  {originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 2},
  {originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -2},
];
let nextId = 0;

/**
 * Screen-reader text, built in so the app needs no extra translation keys. Follows ngx-translate's
 * current language: `fr` / `fr-CA` get French, anything else gets English.
 */
const TEXT = {
  en: {hours: 'Hours', minutes: 'Minutes', chooseTime: 'Choose time', empty: 'empty'},
  fr: {hours: 'Heures', minutes: 'Minutes', chooseTime: "Choisir l'heure", empty: 'vide'},
};

/**
 * Formats one segment of the time for display, always as two digits.
 *
 * @param n The hour (0-23) or minute (0-59), or `null` when the segment is empty.
 * @returns The zero-padded number (`7` → `"07"`), or `"--"` for an empty segment.
 */
const pad = (n: number | null) => (n === null ? '--' : String(n).padStart(2, '0'));

/**
 * Parses a 24-hour time string into its hours and minutes. Used to read the form control's value,
 * so anything that isn't strictly 24-hour (e.g. `"7:05"`, `"2:30 PM"`, `"24:00"`) is rejected.
 *
 * @param value The value to parse. Only strings in the form `HH:mm` or `HH:mm:ss` are accepted; seconds
 *   are ignored. Any other type (`null`, numbers, objects) is rejected.
 * @returns `[hours, minutes]` as numbers, or `null` if `value` isn't a valid 24-hour time.
 */
export function parseHHmm(value: unknown): [number, number] | null {
  const m = typeof value === 'string' ? value.match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/) : null;
  return m ? [+m[1], +m[2]] : null;
}

/**
 * GCWeb-styled 24-hour replacement for `<input type="time">`: a label plus hour/minute segments you
 * type into or spin with the arrow keys, and a dropdown with hour and minute columns.
 *
 * Takes any form control, typically `form.get('name')`. Writes `"HH:mm"` to it, or `null` while empty
 * or only half filled (like the native input).
 * Disable it through the control. Expects the GCWeb theme and ngx-translate to be set up in the app.
 * The label comes from the app's translations; the component's own text is built in (English/French).
 */
@Component({
  selector: 'app-form-timepicker',
  templateUrl: './form-timepicker.component.html',
  styleUrl: './form-timepicker.component.scss',
  imports: [CdkConnectedOverlay, TranslatePipe],
  host: {'class': 'form-group'},
})
export class FormTimepickerComponent {
  /** Form control holding the time as `"HH:mm"` (or `null`), e.g. `form.get('startTime')`. */
  readonly control = input.required<AbstractControl<string | null> | null>();
  /** Translation key for the label. */
  readonly label = input.required<string>();

  protected readonly hour = signal<number | null>(null);
  protected readonly minute = signal<number | null>(null);
  protected readonly disabled = signal(false);
  protected readonly isOpen = signal(false);

  protected readonly labelId = `app-form-timepicker-label-${nextId++}`;
  protected readonly hours = Array.from({length: 24}, (_, i) => i);
  protected readonly minutes = Array.from({length: 60}, (_, i) => i);
  protected readonly positions = POSITIONS;
  protected readonly pad = pad;
  /**
   * The component's own screen-reader text in the current language. Recomputes whenever ngx-translate's
   * current language changes, so switching language updates the component live.
   * Takes no inputs; `fr` and regional French codes (e.g. `fr-CA`) get French, anything else English.
   */
  protected readonly text = computed(() => TEXT[this.translate.currentLang()?.startsWith('fr') ? 'fr' : 'en']);

  private readonly injector = inject(Injector);
  private readonly translate = inject(TranslateService);
  private readonly field = viewChild.required<ElementRef<HTMLElement>>('field');
  private readonly hourEl = viewChild.required<ElementRef<HTMLElement>>('hourEl');
  private readonly minuteEl = viewChild.required<ElementRef<HTMLElement>>('minuteEl');
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  /**
   * The `control` input, guaranteed non-null. Everything inside the component reads the control through
   * this, so a missing control fails loudly with a clear message instead of an obscure error later.
   * Takes no inputs; re-evaluates when a different control is passed to `[control]`.
   *
   * @throws Error when `control` is `null`, which usually means `form.get()` was given a mistyped name.
   */
  private readonly ctrl = computed(() => {
    const control = this.control();
    if (!control) {
      throw new Error(
        'app-form-timepicker: [control] is null. Check the name passed to form.get(); it must match a control in the form.',
      );
    }
    return control;
  });

  /**
   * The time currently shown in the segments, in the format written to the form control.
   * Takes no inputs; recomputes when either segment changes.
   *
   * @returns `"HH:mm"` when both segments are filled, or `null` while either one is empty.
   */
  private readonly value = computed(() => {
    const h = this.hour();
    const m = this.minute();
    return h === null || m === null ? null : `${pad(h)}:${pad(m)}`;
  });

  /** Digits typed so far into the focused segment, e.g. "1" while waiting for "13". */
  private buffer = '';

  /**
   * Keeps the component in step with the form control. Whenever the control's value or disabled state
   * changes (including `setValue`, `disable()` and `enable()` called from outside), the segments and
   * disabled state are updated to match. If a different control is passed to `[control]`, it stops
   * listening to the old one and starts on the new one. Takes no inputs.
   */
  constructor() {
    effect(onCleanup => {
      const control = this.ctrl();
      /**
       * Copies the control's current value and disabled state into the component, and closes the
       * dropdown if the control has been disabled. Takes no inputs; reads `control` directly.
       */
      const sync = () => {
        // Skip our own writes: a half-filled entry writes null and must not wipe the filled segment.
        if (control.value !== this.value()) {
          const parsed = parseHHmm(control.value);
          this.hour.set(parsed?.[0] ?? null);
          this.minute.set(parsed?.[1] ?? null);
        }
        this.disabled.set(control.disabled);
        if (control.disabled) {
          this.close();
        }
      };
      sync();
      const subscription = control.events.subscribe(sync);
      onCleanup(() => subscription.unsubscribe());
    });
  }

  /**
   * Moves keyboard focus to the hours segment, like calling `focus()` on a native input. Used by the
   * label so clicking it focuses the field, and available to the app (e.g. to focus a field with an error).
   * Takes no inputs.
   */
  focus(): void {
    this.focusSegment('hour');
  }

  /**
   * Opens the dropdown with the hour and minute columns. Does nothing while the control is disabled.
   * Once open, focus moves to the selected hour (or the first hour if none is selected).
   * Takes no inputs.
   */
  open(): void {
    if (!this.disabled()) {
      this.isOpen.set(true);
    }
  }

  /**
   * Closes the dropdown. Does nothing if it's already closed.
   *
   * @param restoreFocus `true` to move focus back to the hours segment, used when the dropdown was
   *   being used with the keyboard (Escape, or picking a minute) so focus isn't lost. Defaults to `false`,
   *   e.g. for outside clicks, where focus has already moved somewhere else.
   */
  close(restoreFocus = false): void {
    if (this.isOpen()) {
      this.isOpen.set(false);
      if (restoreFocus) {
        this.focus();
      }
    }
  }

  // Segments

  /**
   * Called when the hours or minutes segment receives focus. Clears any half-typed digit, so typing in
   * a freshly focused segment always starts a new value. Takes no inputs.
   */
  protected onSegmentFocus(): void {
    this.buffer = '';
  }

  /**
   * Handles a key press in the hours or minutes segment: digits type a value, ↑/↓ change it, ←/→ (or
   * `:` / `.` in the hours) switch segment, Backspace/Delete clear it, and Alt+↓ opens the dropdown.
   * Handled keys have their default action prevented; all other keys (e.g. Tab) pass through untouched.
   * Ignored entirely while the control is disabled.
   *
   * @param segment Which segment received the key press: `'hour'` or `'minute'`.
   * @param event The keyboard event from that segment.
   */
  protected onSegmentKeydown(segment: Segment, event: KeyboardEvent): void {
    if (this.disabled()) {
      return;
    }
    const key = event.key;
    if (/^\d$/.test(key)) {
      this.typeDigit(segment, +key);
    } else if (key === 'ArrowDown' && event.altKey) {
      this.open();
    } else if (key === 'ArrowUp' || key === 'ArrowDown') {
      this.spin(segment, key === 'ArrowUp' ? 1 : -1);
    } else if (key === 'ArrowLeft' || key === 'ArrowRight') {
      this.focusSegment(key === 'ArrowRight' ? 'minute' : 'hour');
    } else if (key === 'Backspace' || key === 'Delete') {
      this.buffer = '';
      this.set(segment, null);
    } else if ((key === ':' || key === '.') && segment === 'hour') {
      this.focusSegment('minute');
    } else {
      return; // Let Tab and everything else through.
    }
    event.preventDefault();
  }

  // Dropdown

  /**
   * Called when the dropdown has been added to the page. After it renders, each column is scrolled so
   * its selected option is centred, and focus moves to the selected hour (or the first hour if nothing
   * is selected) so the dropdown can be used straight away with the keyboard. Takes no inputs.
   */
  protected onPanelAttach(): void {
    afterNextRender(
      () => {
        const panel = this.panel()?.nativeElement;
        if (!panel) {
          return;
        }
        for (const column of Array.from(panel.querySelectorAll<HTMLElement>('.app-form-timepicker-column'))) {
          const selected = column.querySelector<HTMLElement>('[aria-pressed="true"]');
          if (selected) {
            column.scrollTop = selected.offsetTop - (column.clientHeight - selected.offsetHeight) / 2;
          }
        }
        (panel.querySelector<HTMLElement>('[aria-pressed="true"]') ?? panel.querySelector('button'))?.focus();
      },
      {injector: this.injector},
    );
  }

  /**
   * Closes the dropdown when the user clicks anywhere outside it. Clicks on the field itself (including
   * the clock toggle) are ignored here, because the toggle opens and closes the dropdown on its own.
   *
   * @param event The click event, reported by the CDK overlay for clicks outside the dropdown.
   */
  protected onOutsideClick(event: MouseEvent): void {
    if (!this.field().nativeElement.contains(event.target as Node)) {
      this.close();
    }
  }

  /**
   * Handles key presses anywhere in the dropdown: Escape closes it and returns focus to the hours
   * segment. Other keys are left to the columns and buttons.
   *
   * @param event The keyboard event, reported by the CDK overlay for keys pressed while the dropdown is open.
   */
  protected onPanelKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close(true);
    }
  }

  /**
   * Moves focus between options in a dropdown column with ↓ and ↑. Each column is a single Tab stop,
   * so arrows (not Tab) move within it. At the first or last option the key does nothing.
   *
   * @param event The keyboard event from an option button in the hours or minutes column.
   */
  protected onColumnKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    const next =
      event.key === 'ArrowDown' ? target.nextElementSibling : event.key === 'ArrowUp' ? target.previousElementSibling : null;
    if (next instanceof HTMLElement) {
      event.preventDefault();
      next.focus();
    }
  }

  /**
   * Selects an option clicked (or activated with Enter/Space) in the dropdown and writes the new time to
   * the control. Picking a minute closes the dropdown and returns focus to the field, but only once an
   * hour has also been chosen; picking an hour keeps it open so the minute can be chosen next.
   *
   * @param segment Which column the option belongs to: `'hour'` or `'minute'`.
   * @param value The option's number: 0-23 for an hour, 0-59 for a minute.
   */
  protected pick(segment: Segment, value: number): void {
    this.set(segment, value);
    if (segment === 'minute' && this.hour() !== null) {
      this.close(true);
    }
  }

  /**
   * Called when focus leaves the field or the dropdown (which live in different parts of the page).
   * If focus has moved to somewhere outside both, the dropdown closes and the control is marked as
   * touched, as a native input does on blur. Moving between the segments, the toggle and the dropdown
   * doesn't count as leaving.
   *
   * @param event The focus event; its `relatedTarget` is the element receiving focus, or `null` if none.
   */
  protected onFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    const stillInside =
      !!next && (this.field().nativeElement.contains(next) || !!this.panel()?.nativeElement.contains(next));
    if (!stillInside) {
      this.close();
      this.ctrl().markAsTouched();
    }
  }

  // Internals

  /**
   * Types one digit into a segment, the way a native time input does. A digit that could start a
   * two-digit value (0-2 for hours, 0-5 for minutes) waits for a second digit ("1" then "3" → 13);
   * a higher digit is final straight away ("7" → 07). If two digits would exceed the maximum (e.g. "25"
   * for hours), the second digit starts over (→ 05). A finished hour moves focus on to the minutes.
   *
   * @param segment The segment being typed into: `'hour'` or `'minute'`.
   * @param digit The digit typed, 0-9.
   */
  private typeDigit(segment: Segment, digit: number): void {
    const combined = +(this.buffer + digit);
    let done: boolean;
    if (this.buffer && combined <= MAX[segment]) {
      this.set(segment, combined);
      done = true;
    } else {
      this.set(segment, digit);
      done = digit * 10 > MAX[segment];
    }
    this.buffer = done ? '' : String(digit);
    if (done && segment === 'hour') {
      this.focusSegment('minute');
    }
  }

  /**
   * Steps a segment up or down by one, wrapping around at the ends (23 → 00 for hours, 59 → 00 for
   * minutes, and the reverse). An empty segment starts at 00 going up, or at the maximum going down.
   *
   * @param segment The segment to change: `'hour'` or `'minute'`.
   * @param dir `1` to step up (↑), `-1` to step down (↓).
   */
  private spin(segment: Segment, dir: 1 | -1): void {
    const size = MAX[segment] + 1;
    const current = this[segment]();
    this.buffer = '';
    this.set(segment, current === null ? (dir > 0 ? 0 : size - 1) : (current + dir + size) % size);
  }

  /**
   * Sets one segment and writes the resulting time to the form control, marking the control dirty.
   * The control gets `"HH:mm"` when both segments are filled, or `null` while either is empty.
   * Every user edit goes through here.
   *
   * @param segment The segment to set: `'hour'` or `'minute'`.
   * @param value The new value (0-23 for hours, 0-59 for minutes), or `null` to clear the segment.
   */
  private set(segment: Segment, value: number | null): void {
    this[segment].set(value);
    const control = this.ctrl();
    control.setValue(this.value());
    control.markAsDirty();
  }

  /**
   * Moves keyboard focus to a segment and clears any half-typed digit, so typing there starts fresh.
   *
   * @param segment The segment to focus: `'hour'` or `'minute'`.
   */
  private focusSegment(segment: Segment): void {
    this.buffer = '';
    (segment === 'hour' ? this.hourEl() : this.minuteEl()).nativeElement.focus();
  }
}
