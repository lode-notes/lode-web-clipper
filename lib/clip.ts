export const pageCaptureModes = ['article', 'full-page', 'selection', 'link'] as const;
export const captureModes = [...pageCaptureModes, 'highlights'] as const;
export type CaptureMode = (typeof captureModes)[number] | 'captions' | 'sections';

export interface ClipMetadata {
  title: string;
  source: string;
  author: string;
  site: string;
  published: string;
  description?: string;
  image?: string;
}

export interface Clip {
  metadata: ClipMetadata;
  content: string;
}

export interface Draft {
  source: string;
  filename: string;
  markdown: string;
  folder?: string;
  capture?: {
    clip: Clip;
    mode: CaptureMode;
    captured: string;
    templateId: string;
    includeHighlights: boolean;
  };
}
export interface CaptureRequest {
  type: 'capture';
  mode: (typeof pageCaptureModes)[number];
  includePageChrome?: boolean;
}

export type CaptureResponse = { clip: Clip } | { error: string };
export type SectionResponse = CaptureResponse | { picking: true };

export function makeLinkClip(source: string, title: string): Clip {
  return {
    metadata: { title: title.trim() || source, source, site: new URL(source).hostname, author: '', published: '' },
    content: `<${source.replace(/[<>\\]/g, (character) => encodeURIComponent(character))}>`,
  };
}
