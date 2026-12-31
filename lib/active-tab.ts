import { t } from './i18n';
import { browser } from 'wxt/browser';
import { makeLinkClip, type CaptureRequest, type CaptureResponse, type Clip } from './clip';

export async function activeWebTab() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined || !tab.url || !/^https?:\/\//i.test(tab.url)) {
    throw new Error(t('Open a web page to clip it.'));
  }
  return { id: tab.id, url: tab.url, title: tab.title ?? '', windowId: tab.windowId };
}

type PageScript = '/content-scripts/capture.js' | '/content-scripts/captions.js' | '/content-scripts/highlight.js';

export async function sendToPage<Response>(tabId: number, script: PageScript, request: object): Promise<Response> {
  const send = async () => {
    const response: Response | undefined = await browser.tabs.sendMessage(tabId, request, { frameId: 0 });
    if (!response) throw new Error(t('The page did not respond.'));
    return response;
  };
  try {
    return await send();
  } catch {
    await browser.scripting.executeScript({ target: { tabId }, files: [script] });
    return await send();
  }
}

export async function captureActiveTab(mode: CaptureRequest['mode'], includePageChrome?: boolean): Promise<Clip> {
  const { id, url, title } = await activeWebTab();
  const request: CaptureRequest = { type: 'capture', mode, includePageChrome };

  let response: CaptureResponse;
  try {
    response = await sendToPage(id, '/content-scripts/capture.js', request);
  } catch {
    if (mode === 'link') return makeLinkClip(url, title);
    throw new Error(t('This page does not allow clipping. Try Link only.'));
  }
  if ('error' in response) throw new Error(response.error);
  if (response.clip.metadata.source !== url) {
    throw new Error(t('The page changed while clipping. Try again.'));
  }
  return response.clip;
}
