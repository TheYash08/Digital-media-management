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

// Icon and tint for a file tile.
const KINDS = {
  pdf: { Icon: FileText, tint: 'bg-[#FBE7E1] text-[#B4321A]', label: 'PDF' },
  ai: { Icon: Layers, tint: 'bg-[#FCEFD9] text-[#9A5B05]', label: 'AI' },
  image: { Icon: ImageIcon, tint: 'bg-[#E6EEFB] text-[#2C5FD3]', label: 'Image' },
  psd: { Icon: Layers, tint: 'bg-[#E6EEFB] text-[#1F4AA8]', label: 'PSD' },
  video: { Icon: Film, tint: 'bg-[#17140F] text-white', label: 'Video' },
  audio: { Icon: Music, tint: 'bg-[#EFE8F7] text-[#5B3A8C]', label: 'Audio' },
  doc: { Icon: FileText, tint: 'bg-[#E6EEFB] text-[#2C5FD3]', label: 'Doc' },
  sheet: { Icon: FileSpreadsheet, tint: 'bg-[#E3F2E8] text-[#1E7A44]', label: 'Sheet' },
  slides: { Icon: Presentation, tint: 'bg-[#FCEFD9] text-[#9A5B05]', label: 'Slides' },
  zip: { Icon: FileArchive, tint: 'bg-[#F4F2EE] text-[#6F6758]', label: 'ZIP' },
  subs: { Icon: Captions, tint: 'bg-[#F4F2EE] text-[#17140F]', label: 'Subtitles' },
  text: { Icon: FileText, tint: 'bg-[#F4F2EE] text-[#6F6758]', label: 'Text' },
  link: { Icon: Link2, tint: 'bg-[#FBE7E1] text-[#E5461C]', label: 'Link' },
  other: { Icon: FileIcon, tint: 'bg-[#F4F2EE] text-[#6F6758]', label: 'File' }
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
  const ext = file.kind === 'link' ? null : extOf(file.name);
  return (
    <span className={`${box} ${tint} relative shrink-0 inline-flex items-center justify-center`} title={label}>
      <Icon className={size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
      {ext && size !== 'sm' && (
        <span className="absolute -bottom-1 -right-1 font-mono text-[8.5px] leading-none uppercase bg-card text-ink border border-line rounded px-[3px] py-[2px]">
          {ext}
        </span>
      )}
    </span>
  );
};
