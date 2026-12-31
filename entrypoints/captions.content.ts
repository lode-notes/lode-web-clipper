import { t, initI18n } from '../lib/i18n';
import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { captionChoices, captureCaptions, type CaptionRequest } from '../lib/captions';

export default defineContentScript({
  registration: 'runtime',
  main(ctx) {
    const onMessage: Parameters<typeof browser.runtime.onMessage.addListener>[0] = (message, sender, respond) => {
      if (sender.id !== browser.runtime.id) return;
      const request = message as CaptionRequest | undefined;
      if (request?.type !== 'caption-choices' && request?.type !== 'capture-captions') return;
      void initI18n().then(() => {
        if (ctx.isInvalid) return;
        if (request?.type === 'caption-choices') {
          respond({ page: location.href, choices: captionChoices() });
        } else if (request?.type === 'capture-captions') {
          void captureCaptions(request.id, request.page).then(respond, () => respond({ error: t('Could not read this caption track.') }));
        }
      });
      return true;
    };
    browser.runtime.onMessage.addListener(onMessage);
    ctx.onInvalidated(() => browser.runtime.onMessage.removeListener(onMessage));
  },
});
