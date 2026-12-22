import React from 'react';
import {
  FileText, Image as ImageIcon, Film, Music, FileSpreadsheet, Presentation,
  FileArchive, Captions, Link2, File as FileIcon, Layers
} from 'lucide-react';

export const FILE_CATEGORIES = [
  { value: 'script', label: 'Scripts & briefs' },
  { value: 'brand', label: 'Brand assets' },
  { value: 'footage', label: 'Footage' },
  { value: 'deliverable', label: 'Edits & deliverables' },
  { value: 'reference', label: 'References' },
  { value: 'other', label: 'Other' }
];
export const categoryLabel = (value) => FILE_CATEGORIES.find((c) => c.value === value)?.label || 'Other';

export const ACCEPT_ATTR = '.pdf,.ai,.png,.jpg,.jpeg,.gif,.webp,.psd,.mp4,.mov,.mp3,.wav,.docx,.xlsx,.pptx,.zip,.txt,.csv,.srt';

export const extOf = (name = '') => (name.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();

// Places agencies keep big files. Matched on the link's host.
const PROVIDERS = [
  [/(^|\.)drive\.google\.com$|(^|\.)docs\.google\.com$/, 'Google Drive'],
  [/(^|\.)dropbox\.com$|(^|\.)db\.tt$/, 'Dropbox'],
  [/(^|\.)frame\.io$|(^|\.)f\.io$/, 'Frame.io'],
  [/(^|\.)wetransfer\.com$|(^|\.)we\.tl$/, 'WeTransfer'],
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/, 'YouTube'],
  [/(^|\.)vimeo\.com$/, 'Vimeo'],
  [/(^|\.)figma\.com$/, 'Figma'],
  [/(^|\.)canva\.com$/, 'Canva'],
  [/(^|\.)notion\.(so|site)$/, 'Notion'],
  [/(^|\.)onedrive\.live\.com$|(^|\.)sharepoint\.com$|(^|\.)1drv\.ms$/, 'OneDrive'],
  [/(^|\.)box\.com$/, 'Box'],
  [/(^|\.)instagram\.com$/, 'Instagram']
];

export const linkHost = (url) => {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
};
export const linkProvider = (url) => {
  const host = linkHost(url);
  return PROVIDERS.find(([re]) => re.test(host))?.[1] || host || 'Link';
};

// Icon and tint for a file tile. The icon and word tell kinds apart, not the colour.
const KINDS = {
  pdf: { Icon: FileText, tint: 'bg-purple-soft text-purple-deep', label: 'PDF' },
  ai: { Icon: Layers, tint: 'bg-purple-soft text-purple-deep', label: 'AI' },
  image: { Icon: ImageIcon, tint: 'bg-purple-soft text-purple-deep', label: 'Image' },
  psd: { Icon: Layers, tint: 'bg-purple-soft text-purple-deep', label: 'PSD' },
  video: { Icon: Film, tint: 'bg-black text-white', label: 'Video' },
  audio: { Icon: Music, tint: 'bg-purple-soft text-purple-deep', label: 'Audio' },
  doc: { Icon: FileText, tint: 'bg-purple-soft text-purple-deep', label: 'Doc' },
  sheet: { Icon: FileSpreadsheet, tint: 'bg-purple-soft text-purple-deep', label: 'Sheet' },
  slides: { Icon: Presentation, tint: 'bg-purple-soft text-purple-deep', label: 'Slides' },
  zip: { Icon: FileArchive, tint: 'bg-purple-soft text-purple-deep', label: 'ZIP' },
  subs: { Icon: Captions, tint: 'bg-purple-soft text-purple-deep', label: 'Subtitles' },
  text: { Icon: FileText, tint: 'bg-purple-soft text-purple-deep', label: 'Text' },
  link: { Icon: Link2, tint: 'bg-purple-soft text-purple-deep', label: 'Link' },
  other: { Icon: FileIcon, tint: 'bg-purple-soft text-purple-deep', label: 'File' }
};
const EXT_KIND = {
  pdf: 'pdf', ai: 'ai', png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', psd: 'psd',
  mp4: 'video', mov: 'video', mp3: 'audio', wav: 'audio', docx: 'doc', xlsx: 'sheet', csv: 'sheet',
  pptx: 'slides', zip: 'zip', srt: 'subs', txt: 'text'
};
export const kindKey = (file) => (file.kind === 'link' ? 'link' : EXT_KIND[extOf(file.name)] || 'other');
export const fileKind = (file) => KINDS[kindKey(file)];

// What the browser can show in the preview panel.
export const previewType = (file) => {
  if (file.kind === 'link') return null;
  const k = kindKey(file);
  if (k === 'image') return 'image';
  if (k === 'pdf') return 'pdf';
  if (extOf(file.name) === 'mp4') return 'video';
  if (k === 'audio') return 'audio';
  if (k === 'text' || k === 'subs') return 'text';
  return null;
};

// A sensible category for a new file, from its type.
export const guessCategory = (name) => {
  const k = EXT_KIND[extOf(name)];
  if (k === 'video') return 'footage';
  if (k === 'image' || k === 'psd' || k === 'ai') return 'brand';
  if (k === 'pdf' || k === 'doc' || k === 'text') return 'script';
  if (k === 'subs') return 'deliverable';
  return 'other';
};

export const FileTile = ({ file, size = 'md' }) => {
  const { Icon, tint, label } = fileKind(file);
  const box = size === 'sm' ? 'w-8 h-8 rounded-md' : 'w-10 h-10 rounded-lg';
  return (
    <span className={`${box} ${tint} relative shrink-0 inline-flex items-center justify-center`} title={label}>
      <Icon className={size === 'sm' ? 'w-4 h-4' : 'w-[18px] h-[18px]'} aria-hidden="true" />
    </span>
  );
};
