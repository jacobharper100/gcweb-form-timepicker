import {ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners} from '@angular/core';
import {provideTranslateService, TranslateService} from '@ngx-translate/core';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideTranslateService({fallbackLang: 'en'}),
    // Demo only: a real app loads these from its translation files.
    provideAppInitializer(() => {
      const translate = inject(TranslateService);
      translate.setTranslation('en', {demo: {scheduledTime: 'Scheduled Vibe Coding Time'}});
      translate.setTranslation('fr', {demo: {scheduledTime: 'Heure prévue pour le vibe coding'}});
    }),
  ],
};
