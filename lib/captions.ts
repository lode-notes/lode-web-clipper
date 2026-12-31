import { t } from './i18n';
import { makeLinkClip } from './clip';

type Cue = { seconds: number; text: string };
export type CaptionChoice = { id: string; title: string; language: string };
export type CaptionRequest = { type: 'caption-choices' } | { type: 'capture-captions'; id: string; page: string };

type CaptionSource = CaptionChoice & {
  url: URL;
  read: () => Promise<Cue[]>;
  timestamp: (seconds: number) => URL;
};

function webUrl(value: string) {
  if (!value) return;
  try {
    const url = new URL(value, document.baseURI);
    if (/^https?:$/.test(url.protocol) && !url.username && !url.password) return url;
  } catch { /* Ignore invalid media URLs. */ }
}

function timeLabel(seconds: number) {
  const whole = Math.floor(seconds);
  const minutes = Math.floor(whole / 60);
  const remainder = String(whole % 60).padStart(2, '0');
  return `${minutes}:${remainder}`;
}

const escapedText = (text: string) => text.replace(/\s+/g, ' ').trim()
  .replace(/[\\`*_{}\[\]<>~|]|&(?=[\w#]+;)/g, '\\$&');
const linkUrl = (url: URL) => url.href.replace(/[<>\\]/g, (char) => encodeURIComponent(char));

function captionSources(): CaptionSource[] {
  const youtube = youtubeSource();
  if (youtube) return [youtube];

  const videos = [...document.querySelectorAll('video')];
  const pageTitle = document.querySelector<HTMLMetaElement>('meta[property="og:title"]')?.content || document.title;
  return videos.flatMap((video, index) => {
    const label = video.getAttribute('aria-label') || video.title || video.closest('figure')?.querySelector('figcaption')?.textContent;
    const title = label?.trim() || (videos.length === 1 ? pageTitle : t('{title} - Video {number}', { title: pageTitle, number: index + 1 }));
    const media = webUrl(video.currentSrc || video.getAttribute('src') || video.querySelector('source[src]')?.getAttribute('src') || '');
    // Streaming manifests and potentially signed media URLs are poor long-term links.
    const source = media && !media.search && !/\.(?:m3u8|mpd)$/i.test(media.pathname) ? media : undefined;
    const page = new URL(location.href);
    if (video.id) page.hash = video.id;
    const url = source ?? page;
    return [...video.textTracks].flatMap((track, trackIndex) => {
      if (track.kind !== 'captions' && track.kind !== 'subtitles') return [];
      const element = [...video.querySelectorAll('track')].find((entry) => entry.track === track);
      if (!track.cues?.length && (!element?.getAttribute('src') || element.readyState === 3)) return [];
      return [{
        id: JSON.stringify([index, trackIndex, track.language, track.label, element?.src]),
        title,
        language: track.label || track.language,
        url,
        read: () => readTrack(track, element),
        timestamp: (seconds: number) => {
          const target = new URL(url);
          if (source) target.hash = `t=${Math.floor(seconds * 1000) / 1000}`;
          return target;
        },
      }];
    });
  });
}

async function readTrack(track: TextTrack, element?: HTMLTrackElement) {
  const mode = track.mode;
  try {
    if (mode === 'disabled') track.mode = 'hidden';
    if (!track.cues?.length && element && element.readyState < 2) {
      await new Promise<void>((resolve) => {
        const finish = () => {
          clearTimeout(timer);
          element.removeEventListener('load', finish);
          element.removeEventListener('error', finish);
          resolve();
        };
        const timer = window.setTimeout(finish, 5000);
        element.addEventListener('load', finish);
        element.addEventListener('error', finish);
      });
    }
    return [...(track.cues ?? [])].flatMap((cue) => cue instanceof VTTCue
      ? [{ seconds: cue.startTime, text: cue.getCueAsHTML().textContent ?? '' }] : []);
  } finally {
    if (mode === 'disabled' && track.mode === 'hidden') track.mode = mode;
  }
}

function youtubeSource(): CaptionSource | undefined {
  const page = new URL(location.href);
  const videoId = page.searchParams.get('v');
  if (!['www.youtube.com', 'youtube.com'].includes(page.hostname)
    || page.pathname !== '/watch' || !videoId || !/^[\w-]{11}$/.test(videoId)) return;
  const watch = document.querySelector('ytd-watch-flexy[video-id]');
  if (watch && watch.getAttribute('video-id') !== videoId) return;
  const segments = 'ytd-transcript-segment-renderer, transcript-segment-view-model';
  const transcriptButton = () => document.querySelector<HTMLElement>(
    'ytd-video-description-transcript-section-renderer button, button[aria-label="Show transcript"]',
  );
  const subtitles = document.querySelector('button.ytp-subtitles-button:not([disabled]):not([aria-disabled="true"])');
  if (!transcriptButton() && !document.querySelector(segments) && !subtitles?.getClientRects().length) return;
  const url = new URL(`https://www.youtube.com/watch?v=${videoId}`);
  const title = document.querySelector('ytd-watch-metadata h1')?.textContent?.trim()
    || document.querySelector<HTMLMetaElement>('meta[property="og:title"]')?.content || document.title.replace(/ - YouTube$/, '');
  return {
    id: videoId, url, title, language: '',
    async read() {
      const readRows = () => [...document.querySelectorAll(segments)].flatMap((row) => {
        const clock = row.querySelector('.segment-timestamp, .ytwTranscriptSegmentViewModelTimestamp')?.textContent?.trim() ?? '';
        const text = row.querySelector('.segment-text, span[role="text"]')?.textContent ?? '';
        if (!/^\d+:\d{2}(?::\d{2})?$/.test(clock)) return [];
        const seconds = clock.split(':').reduce((total, value) => total * 60 + Number(value), 0);
        return [{ seconds, text }];
      });
      if (!readRows().length && !transcriptButton()) document.querySelector<HTMLElement>('ytd-text-inline-expander #expand')?.click();
      let opened = false;
      for (let attempt = 0; attempt < 30 && location.href === page.href; attempt++) {
        const rows = readRows();
        if (rows.length) return rows;
        const button = transcriptButton();
        if (!opened && button) {
          button.click();
          opened = true;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 200));
      }
      return [];
    },
    timestamp(seconds) {
      const target = new URL(url);
      target.searchParams.set('t', `${Math.floor(seconds)}s`);
      return target;
    },
  };
}

export function captionChoices(): CaptionChoice[] {
  return captionSources().map(({ id, title, language }) => ({ id, title, language }));
}

export async function captureCaptions(id: string, page: string) {
  const source = location.href === page && captionSources().find((entry) => entry.id === id);
  if (!source) return { error: t('The caption track changed. Reopen the clipper and try again.') };
  const cues = await source.read();
  if (location.href !== page) return { error: t('The page changed while clipping. Try again.') };
  const rows = [];
  let characters = 0;
  for (const { seconds, text } of cues) {
    const line = escapedText(text);
    if (!line || !Number.isFinite(seconds) || seconds < 0) continue;
    const row = `- [${timeLabel(seconds)}](<${linkUrl(source.timestamp(seconds))}> "Lode caption") ${line}`;
    characters += row.length + 1;
    if (characters > 750_000) return { error: t('This caption track is too large to clip as one note.') };
    rows.push(row);
  }
  if (!rows.length) return { error: t('Could not read this caption track. Try opening the transcript or turning on captions on the page.') };
  const clip = makeLinkClip(source.url.href, source.title);
  clip.content = `[${escapedText(clip.metadata.title)}](<${linkUrl(source.url)}>)\n\n## Captions\n\n${rows.join('\n')}`;
  return { clip };
}
