import {Component, inject} from '@angular/core';
import {FormControl, FormGroup} from '@angular/forms';
import {TranslateService} from '@ngx-translate/core';
import {FormTimepickerComponent} from '../lib/form-timepicker/form-timepicker.component';

type Lang = 'en' | 'fr';

@Component({
  selector: 'app-root',
  imports: [FormTimepickerComponent],
  templateUrl: './app.html',
})
export class App {
  private readonly translate = inject(TranslateService);
  private readonly params = new URLSearchParams(location.search);

  protected readonly lang = this.translate.currentLang;
  // `?disabled` shows the disabled state, for the accessibility tests in e2e/.
  readonly form = new FormGroup({
    scheduledTime: new FormControl<string | null>({value: null, disabled: this.params.has('disabled')}),
  });

  constructor() {
    this.setLang(this.params.get('lang') === 'fr' ? 'fr' : 'en');
  }

  protected setLang(lang: Lang): void {
    this.translate.use(lang);
    document.documentElement.lang = lang; // Screen readers pick their voice from this.
  }
}
