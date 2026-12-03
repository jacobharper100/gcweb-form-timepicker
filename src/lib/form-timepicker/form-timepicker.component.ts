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

const pad = (n: number | null) => (n === null ? '--' : String(n).padStart(2, '0'));

/** Parses 24-hour `HH:mm` (optionally `:ss`, ignored) into `[hours, minutes]`, else `null`. */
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
  protected readonly text = computed(() => TEXT[this.translate.currentLang()?.startsWith('fr') ? 'fr' : 'en']);

  private readonly injector = inject(Injector);
  private readonly translate = inject(TranslateService);
  private readonly field = viewChild.required<ElementRef<HTMLElement>>('field');
  private readonly hourEl = viewChild.required<ElementRef<HTMLElement>>('hourEl');
  private readonly minuteEl = viewChild.required<ElementRef<HTMLElement>>('minuteEl');
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  /** `control`, failing loudly when `form.get()` found nothing (usually a mistyped control name). */
  private readonly ctrl = computed(() => {
    const control = this.control();
    if (!control) {
      throw new Error(
        'app-form-timepicker: [control] is null. Check the name passed to form.get(); it must match a control in the form.',
      );
    }
    return control;
  });

  private readonly value = computed(() => {
    const h = this.hour();
    const m = this.minute();
    return h === null || m === null ? null : `${pad(h)}:${pad(m)}`;
  });

  /** Digits typed so far into the focused segment, e.g. "1" while waiting for "13". */
  private buffer = '';

  constructor() {
    // Mirror the control's value and disabled state, including changes made from outside.
    effect(onCleanup => {
      const control = this.ctrl();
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

  /** Focuses the hours segment, like `focus()` on a native input. */
  focus(): void {
    this.focusSegment('hour');
  }

  /** Opens the dropdown. */
  open(): void {
    if (!this.disabled()) {
      this.isOpen.set(true);
    }
  }

  /** Closes the dropdown, optionally moving focus back to the hours segment. */
  close(restoreFocus = false): void {
    if (this.isOpen()) {
      this.isOpen.set(false);
      if (restoreFocus) {
        this.focus();
      }
    }
  }

  // Segments

  protected onSegmentFocus(): void {
    this.buffer = '';
  }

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

  protected onOutsideClick(event: MouseEvent): void {
    // Clicks on the field (including the toggle) are handled by the field itself.
    if (!this.field().nativeElement.contains(event.target as Node)) {
      this.close();
    }
  }

  protected onPanelKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close(true);
    }
  }

  /** Arrow keys move between options in a column; each column is a single Tab stop. */
  protected onColumnKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    const next =
      event.key === 'ArrowDown' ? target.nextElementSibling : event.key === 'ArrowUp' ? target.previousElementSibling : null;
    if (next instanceof HTMLElement) {
      event.preventDefault();
      next.focus();
    }
  }

  protected pick(segment: Segment, value: number): void {
    this.set(segment, value);
    if (segment === 'minute' && this.hour() !== null) {
      this.close(true);
    }
  }

  /** Runs for both the field and the dropdown, which live in different parts of the DOM. */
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

  /** Native-style typing: "1" waits for a second digit, "13" commits; "7" commits right away. */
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

  private spin(segment: Segment, dir: 1 | -1): void {
    const size = MAX[segment] + 1;
    const current = this[segment]();
    this.buffer = '';
    this.set(segment, current === null ? (dir > 0 ? 0 : size - 1) : (current + dir + size) % size);
  }

  private set(segment: Segment, value: number | null): void {
    this[segment].set(value);
    const control = this.ctrl();
    control.setValue(this.value());
    control.markAsDirty();
  }

  private focusSegment(segment: Segment): void {
    this.buffer = '';
    (segment === 'hour' ? this.hourEl() : this.minuteEl()).nativeElement.focus();
  }
}
