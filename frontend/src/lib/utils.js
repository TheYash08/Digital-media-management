import { clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Our own type steps (see index.css); without this they'd be read as colours.
const twMerge = extendTailwindMerge({
  extend: { classGroups: { 'font-size': [{ text: ['tiny', 'small', 'body', 'read', 'section', 'title', 'lede'] }] } }
});

// Joins class names; when two set the same thing, the later one wins.
// Aceternity UI components import this from '@/lib/utils'.
export function cn(...inputs) {
  return twMerge(clsx(inputs));
}
