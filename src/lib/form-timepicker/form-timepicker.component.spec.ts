import {Component, signal} from '@angular/core';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {FormControl, FormGroup} from '@angular/forms';
import {provideTranslateService, TranslateService} from '@ngx-translate/core';
import {FormTimepickerComponent, parseHHmm} from './form-timepicker.component';

@Component({
  imports: [FormTimepickerComponent],
  template: `
    <app-form-timepicker [control]="form.get(name())" [label]="'form.time'"/>
    <button id="outside">Outside</button>`,
})
class Host {
  readonly form = new FormGroup({
    startTime: new FormControl<string | null>('14:30'),
    endTime: new FormControl<string | null>('22:15'),
  });
  readonly name = signal('startTime');
}

describe('parseHHmm', () => {
  it('accepts 24-hour HH:mm, ignoring seconds', () => {
    expect(parseHHmm('00:00')).toEqual([0, 0]);
    expect(parseHHmm('09:05')).toEqual([9, 5]);
    expect(parseHHmm('23:59:30')).toEqual([23, 59]);
  });

  it('rejects anything else', () => {
    for (const bad of ['24:00', '12:60', '7:05', '07:5', '12:00 PM', ' 12:00', '', null, undefined, 1430, {}]) {
      expect(parseHHmm(bad)).toBeNull();
    }
  });
});

describe('FormTimepickerComponent', () => {
  let fixture: ComponentFixture<Host>;
  let el: HTMLElement;
  let hour: HTMLElement;
  let minute: HTMLElement;
  let toggle: HTMLButtonElement;

  const host = () => fixture.componentInstance;
  const control = () => host().form.get(host().name())!;
  const panel = () => document.querySelector<HTMLElement>('.app-form-timepicker-panel');
  const column = (i: number) => Array.from(document.querySelectorAll('.app-form-timepicker-column')[i].querySelectorAll('button'));
  const key = (target: Element, k: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', {key: k, bubbles: true, cancelable: true, ...init});
    target.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  };
  const type = (target: HTMLElement, digits: string) => {
    target.focus();
    for (const d of digits) key(target, d);
  };
  const openPanel = async () => {
    toggle.click();
    fixture.detectChanges();
    await fixture.whenStable(); // Lets the panel focus its selected option.
  };

  beforeEach(() => {
    TestBed.configureTestingModule({providers: [provideTranslateService({lang: 'en'})]});
    TestBed.inject(TranslateService).setTranslation('en', {form: {time: 'Scheduled Time'}});
    TestBed.inject(TranslateService).setTranslation('fr', {form: {time: 'Heure prévue'}});
    fixture = TestBed.createComponent(Host);
    fixture.autoDetectChanges();
    fixture.detectChanges();
    el = fixture.nativeElement;
    [hour, minute] = Array.from(el.querySelectorAll<HTMLElement>('[role=spinbutton]'));
    toggle = el.querySelector('.app-form-timepicker-toggle')!;
  });

  describe('rendering', () => {
    it('renders the translated label and names the field with it', () => {
      const label = el.querySelector('label')!;
      expect(label.textContent).toBe('Scheduled Time');
      expect(el.querySelector('[role=group]')!.getAttribute('aria-labelledby')).toBe(label.id);
    });

    it('gives each instance its own label id', () => {
      const other = TestBed.createComponent(Host);
      other.detectChanges();
      expect(other.nativeElement.querySelector('label').id).not.toBe(el.querySelector('label')!.id);
    });

    it('uses the GCWeb form classes', () => {
      expect(el.querySelector('app-form-timepicker')!.classList).toContain('form-group');
      expect(el.querySelector('[role=group]')!.classList).toContain('form-control');
    });

    it('shows the control value in 24-hour segments', () => {
      expect([hour.textContent, minute.textContent]).toEqual(['14', '30']);
      expect(hour.getAttribute('aria-valuenow')).toBe('14');
      expect(minute.getAttribute('aria-valuetext')).toBe('30');
    });

    it('shows --:-- and no aria-valuenow for an empty or invalid value', () => {
      for (const value of [null, '2:30 PM', '25:00']) {
        control().setValue(value);
        fixture.detectChanges();
        expect([hour.textContent, minute.textContent]).toEqual(['--', '--']);
        expect(hour.hasAttribute('aria-valuenow')).toBe(false);
        expect(hour.getAttribute('aria-valuetext')).toBe('empty');
      }
    });
  });

  describe('control binding', () => {
    it('follows outside setValue', () => {
      control().setValue('07:05');
      fixture.detectChanges();
      expect([hour.textContent, minute.textContent]).toEqual(['07', '05']);
    });

    it('writes into the form group through form.get()', () => {
      type(hour, '08');
      type(minute, '15');
      expect(host().form.value).toEqual({startTime: '08:15', endTime: '22:15'});
    });

    it('switches to another control passed to [control]', () => {
      host().name.set('endTime');
      fixture.detectChanges();
      expect([hour.textContent, minute.textContent]).toEqual(['22', '15']);
      type(minute, '00');
      expect(host().form.value).toEqual({startTime: '14:30', endTime: '22:00'});
    });

    it('stops listening to the previous control after switching', () => {
      const old = control();
      host().name.set('endTime');
      fixture.detectChanges();
      old.setValue('01:01');
      fixture.detectChanges();
      expect(hour.textContent).toBe('22');
    });

    it('throws a clear error when form.get() finds no control', () => {
      host().name.set('statTime'); // Typo.
      expect(() => fixture.detectChanges()).toThrow(/\[control\] is null.*form\.get\(\)/);
    });

    it('marks the control dirty on edit, and touched when focus leaves', () => {
      expect(control().pristine).toBe(true);
      type(hour, '9');
      expect(control().dirty).toBe(true);
      expect(control().touched).toBe(false);
      el.querySelector<HTMLElement>('#outside')!.focus();
      expect(control().touched).toBe(true);
    });

    it('stays untouched while focus moves between the segments', () => {
      hour.focus();
      minute.focus();
      expect(control().touched).toBe(false);
    });

    it('writes null for partial input without clearing the other segment, and adds no errors', () => {
      key(minute, 'Backspace');
      expect(control().value).toBeNull();
      expect([hour.textContent, minute.textContent]).toEqual(['14', '--']);
      expect(control().valid).toBe(true);
    });
  });

  describe('typing', () => {
    it('types like a native time input and auto-advances', () => {
      type(hour, '19');
      expect(document.activeElement).toBe(minute);
      type(minute, '45');
      expect(control().value).toBe('19:45');
    });

    it('commits a first hour digit above 2 right away', () => {
      type(hour, '7');
      expect(control().value).toBe('07:30');
      expect(document.activeElement).toBe(minute);
    });

    it('waits for a second digit after 0-2, staying on the hours', () => {
      type(hour, '2');
      expect(control().value).toBe('02:30');
      expect(document.activeElement).toBe(hour);
      key(hour, '3');
      expect(control().value).toBe('23:30');
    });

    it('starts over when two digits would exceed the maximum', () => {
      type(hour, '25'); // 25 isn't an hour: becomes 05
      expect(control().value).toBe('05:30');
      type(minute, '7'); // >5 commits right away
      expect(control().value).toBe('05:07');
      type(minute, '59');
      expect(control().value).toBe('05:59');
    });

    it('restarts the digit buffer when the segment is refocused', () => {
      type(hour, '1');
      minute.focus();
      type(hour, '2');
      expect(control().value).toBe('02:30'); // Not 12.
    });

    it('moves from hours to minutes on ":" or "."', () => {
      hour.focus();
      key(hour, ':');
      expect(document.activeElement).toBe(minute);
      hour.focus();
      key(hour, '.');
      expect(document.activeElement).toBe(minute);
    });

    it('clears a segment with Backspace or Delete', () => {
      key(hour, 'Delete');
      expect(hour.textContent).toBe('--');
      key(minute, 'Backspace');
      expect(control().value).toBeNull();
    });

    it('ignores letters and lets Tab through', () => {
      expect(key(hour, 'a').defaultPrevented).toBe(false);
      expect(key(hour, 'Tab').defaultPrevented).toBe(false);
      expect(control().value).toBe('14:30');
    });
  });

  describe('arrow keys', () => {
    it('spins segments in 1-step increments, wrapping both ways', () => {
      key(minute, 'ArrowUp');
      expect(control().value).toBe('14:31');
      control().setValue('23:59');
      key(hour, 'ArrowUp');
      key(minute, 'ArrowUp');
      expect(control().value).toBe('00:00');
      key(hour, 'ArrowDown');
      key(minute, 'ArrowDown');
      expect(control().value).toBe('23:59');
    });

    it('starts an empty segment at 00 going up and the maximum going down', () => {
      control().setValue(null);
      key(hour, 'ArrowUp');
      key(minute, 'ArrowDown');
      expect(control().value).toBe('00:59');
    });

    it('moves between segments with left and right', () => {
      hour.focus();
      key(hour, 'ArrowRight');
      expect(document.activeElement).toBe(minute);
      key(minute, 'ArrowLeft');
      expect(document.activeElement).toBe(hour);
    });
  });

  describe('dropdown', () => {
    it('opens from the toggle with every hour and minute, and no AM/PM', async () => {
      await openPanel();
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(column(0).map(b => b.textContent)).toEqual(Array.from({length: 24}, (_, i) => String(i).padStart(2, '0')));
      expect(column(1)).toHaveLength(60);
      expect(panel()!.textContent).not.toMatch(/AM|PM/i);
    });

    it('opens with Alt+ArrowDown and focuses the selected hour', async () => {
      hour.focus();
      key(hour, 'ArrowDown', {altKey: true});
      await fixture.whenStable();
      expect(panel()).not.toBeNull();
      expect(control().value).toBe('14:30'); // Alt+Down opens, it doesn't spin.
      expect(document.activeElement).toBe(column(0)[14]);
    });

    it('marks the current time as pressed and makes it the only Tab stop per column', async () => {
      await openPanel();
      for (const [i, selected] of [[0, 14], [1, 30]]) {
        const buttons = column(i);
        expect(buttons.filter(b => b.getAttribute('aria-pressed') === 'true')).toEqual([buttons[selected]]);
        expect(buttons.filter(b => b.tabIndex === 0)).toEqual([buttons[selected]]);
      }
    });

    it('makes the first option the Tab stop when nothing is selected', async () => {
      control().setValue(null);
      await openPanel();
      expect(column(0).filter(b => b.tabIndex === 0)).toEqual([column(0)[0]]);
      expect(document.activeElement).toBe(column(0)[0]);
    });

    it('moves focus within a column with the arrow keys', async () => {
      await openPanel();
      key(column(0)[14], 'ArrowDown');
      expect(document.activeElement).toBe(column(0)[15]);
      key(column(0)[15], 'ArrowUp');
      key(column(0)[14], 'ArrowUp');
      expect(document.activeElement).toBe(column(0)[13]);
    });

    it('keeps the panel open after picking an hour, and closes after the minute', async () => {
      await openPanel();
      column(0)[18].click();
      fixture.detectChanges();
      expect(panel()).not.toBeNull();
      column(1)[45].click();
      fixture.detectChanges();
      expect(control().value).toBe('18:45');
      expect(panel()).toBeNull();
      expect(document.activeElement).toBe(hour);
    });

    it('stays open after picking a minute while the hour is empty', async () => {
      control().setValue(null);
      await openPanel();
      column(1)[5].click();
      fixture.detectChanges();
      expect(panel()).not.toBeNull();
    });

    it('closes on Escape and returns focus to the hours', async () => {
      await openPanel();
      key(column(0)[14], 'Escape');
      expect(panel()).toBeNull();
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(hour);
    });

    it('closes when the toggle is clicked again', async () => {
      await openPanel();
      toggle.click();
      fixture.detectChanges();
      expect(panel()).toBeNull();
    });

    it('closes and marks touched when focus leaves the component', async () => {
      await openPanel();
      el.querySelector<HTMLElement>('#outside')!.focus();
      fixture.detectChanges();
      expect(panel()).toBeNull();
      expect(control().touched).toBe(true);
    });
  });

  describe('language', () => {
    const useLang = (lang: string) => {
      TestBed.inject(TranslateService).use(lang);
      fixture.detectChanges();
    };
    /** Every piece of screen-reader text the component renders itself. */
    const ownText = () => ({
      hours: hour.getAttribute('aria-label'),
      minutes: minute.getAttribute('aria-label'),
      toggle: toggle.getAttribute('aria-label'),
      empty: (control().setValue(null), fixture.detectChanges(), hour.getAttribute('aria-valuetext')),
    });

    it('uses English by default', () => {
      expect(ownText()).toEqual({hours: 'Hours', minutes: 'Minutes', toggle: 'Choose time', empty: 'empty'});
    });

    it('switches its own text and the label to French, live', () => {
      useLang('fr');
      expect(el.querySelector('label')!.textContent).toBe('Heure prévue');
      expect(ownText()).toEqual({hours: 'Heures', minutes: 'Minutes', toggle: "Choisir l'heure", empty: 'vide'});
      useLang('en');
      expect(el.querySelector('label')!.textContent).toBe('Scheduled Time');
      expect(hour.getAttribute('aria-label')).toBe('Hours');
    });

    it('treats regional French codes as French', () => {
      TestBed.inject(TranslateService).setTranslation('fr-CA', {});
      useLang('fr-CA');
      expect(hour.getAttribute('aria-label')).toBe('Heures');
    });

    it('falls back to English for other languages', () => {
      TestBed.inject(TranslateService).setTranslation('de', {});
      useLang('de');
      expect(hour.getAttribute('aria-label')).toBe('Hours');
    });

    it('translates the dropdown too', async () => {
      useLang('fr');
      await openPanel();
      const dialog = document.querySelector('[role=dialog]')!;
      expect(dialog.getAttribute('aria-label')).toBe("Choisir l'heure");
      const groups = Array.from(dialog.querySelectorAll('[role=group]')).map(g => g.getAttribute('aria-label'));
      expect(groups).toEqual(['Heures', 'Minutes']);
    });
  });

  describe('disabled', () => {
    beforeEach(() => {
      control().disable();
      fixture.detectChanges();
    });

    it('takes the segments out of the Tab order and disables the toggle', () => {
      expect(hour.tabIndex).toBe(-1);
      expect(minute.tabIndex).toBe(-1);
      expect(toggle.disabled).toBe(true);
      expect(el.querySelector('[role=group]')!.getAttribute('aria-disabled')).toBe('true');
      expect(hour.getAttribute('aria-disabled')).toBe('true');
    });

    it('ignores typing and arrow keys', () => {
      key(hour, 'ArrowUp');
      key(hour, '9');
      expect(control().value).toBe('14:30');
    });

    it('does not open the dropdown', () => {
      key(hour, 'ArrowDown', {altKey: true});
      expect(panel()).toBeNull();
    });

    it('closes an open dropdown when the control is disabled', async () => {
      control().enable();
      fixture.detectChanges();
      await openPanel();
      control().disable();
      fixture.detectChanges();
      expect(panel()).toBeNull();
    });
  });
});
