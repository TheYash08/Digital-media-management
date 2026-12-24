import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ChevronDown, Clock, File as FileIcon, Globe, Lock, Mic, Paperclip, PenLine, SendHorizontal, Smile, X } from 'lucide-react';
import { MentionTextarea } from './mentions';
import { VoicePlayer, VoiceRecorder, canRecord } from './VoiceNote';
import { formatTime, useClock } from './reviewUtils';
import { formatFileSize } from '../../services/fileService';
import { DropMenu } from '../ui/menu';
import Popover from '../ui/popover';

const EMOJI = '😀 😄 😂 😊 😍 🤩 😎 🤔 😅 😬 😮 😢 👍 👎 👏 🙌 🙏 💪 👌 ✌️ 👀 ❤️ 🔥 ✨ ⭐ 🎉 🎬 🎥 🎵 🔊 🔇 ⏩ ✅ ❌ ❗ ❓ 💯 💡 📌 ⏰'.split(' ');
const ACCEPT = 'image/*,audio/*,video/mp4,video/quicktime,video/webm,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.srt,.vtt,.psd,.ai,.zip';
const MAX_BYTES = 25 * 1024 * 1024;
const MAX_FILES = 10;
const icon = 'w-[18px] h-[18px]';

const TimeChip = ({ clock, fps, format }) => {
  const label = useClock(clock, (ms) => formatTime(ms, fps, format));
  return <span className="num shrink-0 px-1.5 rounded-md bg-purple/35 text-[#D9CBFF] text-body leading-6">{format === 'frames' ? `Frame ${label}` : label}</span>;
};

// Where comments and replies are written, recorded, or drawn.
// docked: fills the foot of the panel, edge to edge, instead of sitting in its own box.
// onSend({ body, files, pin, internal }) should throw if it couldn't be sent.
export const Composer = forwardRef(({
  people, clock, fps, format, reply = false, docked = false, placeholder, label, autoFocus,
  allowInternal, attach, draw, onStart, onSend, onEscape, draftText
}, ref) => {
  // draftText keeps the words when this box is rebuilt for another version.
  const [text, setText] = useState(draftText?.current || '');
  useEffect(() => { if (draftText) draftText.current = text; }, [text, draftText]);
  const [pin, setPin] = useState(true);
  const [internal, setInternal] = useState(false);
  const [files, setFiles] = useState([]); // { key, name, size, kind, url, progress, done, error }
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState('');
  const box = useRef(null);
  const picker = useRef(null);
  const mounted = useRef(true);
  useImperativeHandle(ref, () => ({ focus: () => box.current?.focus() }));
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const patch = (key, fields) => { if (mounted.current) setFiles((list) => list.map((f) => (f.key === key ? { ...f, ...fields } : f))); };

  // Files go up straight away, so sending doesn't have to wait for them.
  const add = (file, meta = {}) => {
    const key = `${Date.now()}-${Math.random()}`;
    const done = attach(file, meta, (p) => patch(key, { progress: p }));
    done.catch((err) => patch(key, { error: err.message || 'This didn’t upload.' }));
    const entry = { key, name: file.name, size: file.size, kind: meta.kind || 'file', mimeType: file.type, durationMs: meta.durationMs, peaks: meta.peaks, url: URL.createObjectURL(file), progress: 0, done };
    setFiles((list) => [...list, entry]);
  };
  const addFiles = (list) => {
    setError('');
    const room = MAX_FILES - files.length;
    const all = [...list];
    if (all.length > room) setError(`A comment can have up to ${MAX_FILES} files.`);
    all.slice(0, room).forEach((f) => {
      if (f.size > MAX_BYTES) setError(`${f.name} is too big. Files can be up to 25 MB.`);
      else add(f, { kind: 'file' });
    });
  };
  const remove = (f) => { URL.revokeObjectURL(f.url); setFiles((list) => list.filter((x) => x !== f)); setError(''); };

  const insert = (emoji) => {
    const el = box.current;
    const at = el?.selectionStart ?? text.length;
    setText(`${text.slice(0, at)}${emoji}${text.slice(el?.selectionEnd ?? at)}`);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + emoji.length, at + emoji.length); });
  };

  const failed = files.some((f) => f.error);
  const ready = (text.trim() || files.length > 0) && !failed && !recording;
  const submit = async (e) => {
    e?.preventDefault();
    if (!ready) { if (failed) setError('Remove the file that didn’t upload, or add it again.'); else box.current?.focus(); return; }
    const kept = { text, files };
    setText('');
    setFiles([]);
    setError('');
    try {
      await onSend({ body: text.trim(), files, pin, internal: !!allowInternal && internal });
      files.forEach((f) => URL.revokeObjectURL(f.url));
    } catch (err) {
      // Back in the box, unless something new was started meanwhile.
      if (!mounted.current) return;
      setText((now) => now || kept.text);
      setFiles((now) => (now.length ? now : kept.files));
      setError(err.name === 'TypeError' || !err.message ? 'Your comment didn’t send. Check your connection, then send it again.' : err.message);
    }
  };

  return (
    <form onSubmit={submit} aria-label={label} className={`relative bg-ink-3 ${docked ? 'border-t border-line-dark focus-within:border-purple-bright/60 transition-colors' : 'rounded-xl ring-1 ring-line-dark focus-within:ring-purple-bright/60 transition-shadow'}`}
      onDragOver={(e) => { if (attach && e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
      onDrop={(e) => { if (attach && e.dataTransfer.files.length) { e.preventDefault(); addFiles(e.dataTransfer.files); } }}>
      <div className={`flex items-start gap-2 px-3 ${docked ? 'pt-3.5' : 'pt-2.5'}`}>
        {!reply && pin && <TimeChip clock={clock} fps={fps} format={format} />}
        <div className="flex-1 min-w-0">
          <MentionTextarea
            people={people} ref={box} value={text} autoFocus={autoFocus}
            onChange={(e) => { setText(e.target.value); setError(''); }}
            onFocus={onStart}
            onPaste={(e) => { if (attach && e.clipboardData.files.length) { e.preventDefault(); addFiles(e.clipboardData.files); } }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !window.matchMedia('(pointer: coarse)').matches) submit(e);
              if (e.key === 'Escape') { onEscape?.(); e.currentTarget.blur(); }
            }}
            rows={1} maxLength={2000} placeholder={placeholder} aria-label={label}
            className="block w-full max-h-40 min-h-6 resize-none bg-transparent outline-none text-body pointer-coarse:text-base leading-6 text-white placeholder:text-mute-dark [field-sizing:content]"
          />
        </div>
      </div>

      {files.length > 0 && (
        <ul className="px-3 pt-2 space-y-1.5" aria-label="Files to send">
          {files.map((f) => (
            <li key={f.key} className="flex items-center gap-2 text-small">
              {f.kind === 'voice' ? <span className="flex-1 min-w-0"><VoicePlayer note={f} /></span> : (
                <>
                  {f.mimeType.startsWith('image/') ? <img src={f.url} alt="" className="w-9 h-9 rounded-md object-cover shrink-0" /> : <span className="w-9 h-9 rounded-md bg-white/10 flex items-center justify-center shrink-0"><FileIcon className="w-4 h-4" aria-hidden="true" /></span>}
                  <span className="flex-1 min-w-0"><span className="block truncate">{f.name}</span><span className={`block ${f.error ? 'text-[#FF9AA2]' : 'text-mute-dark'}`}>{f.error || (f.progress < 1 ? `Uploading ${Math.round(f.progress * 100)}%` : formatFileSize(f.size))}</span></span>
                </>
              )}
              {f.kind === 'voice' && (f.error || f.progress < 1) && <span className={f.error ? 'text-[#FF9AA2]' : 'num text-mute-dark'} role={f.error ? 'alert' : undefined}>{f.error || `${Math.round(f.progress * 100)}%`}</span>}
              <button type="button" onClick={() => remove(f)} aria-label={`Remove ${f.name}`} title="Remove" className="btn-icon !w-8 !h-8 pointer-coarse:!w-11 pointer-coarse:!h-11"><X className="w-4 h-4" /></button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="px-3 pt-2 text-small text-[#FF9AA2]" role="alert">{error}</p>}

      {recording ? (
        <VoiceRecorder onDone={(file, meta) => { setRecording(false); add(file, { kind: 'voice', ...meta }); }} onCancel={(message) => { setRecording(false); setError(message); }} />
      ) : (
        <div className={`flex items-center [&_.btn-icon]:pointer-fine:w-8 ${docked ? 'px-2 pt-2 pb-2.5 [&_.btn-icon]:rounded-lg' : 'p-1'}`}>
          {!reply && <button type="button" onClick={() => setPin((v) => !v)} aria-pressed={pin} aria-label="Pin to this moment" title={pin ? 'On this moment. Press to comment on the whole video.' : 'On the whole video. Press to pin to this moment.'} className={`btn-icon ${pin ? '!text-purple-bright' : ''}`}><Clock className={icon} /></button>}
          {attach && canRecord() && <button type="button" onClick={() => { onStart?.(); setError(''); setRecording(true); }} disabled={files.length >= MAX_FILES} aria-label="Record a voice note" title="Record a voice note" className="btn-icon"><Mic className={icon} /></button>}
          {attach && (
            <>
              <button type="button" onClick={() => picker.current.click()} aria-label="Attach a file" title="Attach a file" className="btn-icon"><Paperclip className={icon} /></button>
              <input ref={picker} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
            </>
          )}
          <Popover label="Emoji" side="top" align="left" width="w-full max-w-[320px]" className="static pointer-coarse:hidden" trigger={<button type="button" className="btn-icon"><Smile className={icon} /></button>}>
            {(close) => <div className="grid grid-cols-8">{EMOJI.map((x) => <button key={x} type="button" onClick={() => { close(); insert(x); }} aria-label={x} className="h-9 rounded-lg text-[20px] hover:bg-white/10">{x}</button>)}</div>}
          </Popover>
          {draw && <button type="button" onClick={draw.toggle} aria-pressed={draw.on} aria-label={draw.count ? 'Drawing added. Draw more' : 'Draw on the frame'} title="Draw on the frame (D)" className={`btn-icon ${draw.on || draw.count ? '!text-purple-bright' : ''}`}><PenLine className={icon} /></button>}
          <span className="ml-auto" />
          {allowInternal && (
            <DropMenu label="Who sees this" side="top" width="w-56"
              trigger={<button type="button" className="btn-sm h-9 pointer-coarse:h-11 px-2.5 mr-2 rounded-lg whitespace-nowrap inline-flex items-center gap-1.5 text-small font-semibold bg-white/[0.08] hover:bg-white/[0.14]" aria-label={`Who sees this: ${internal ? 'team only' : 'public'}`}>{internal ? <Lock className="w-3.5 h-3.5" /> : <Globe className="w-3.5 h-3.5" />}<span className="side:max-lg:hidden">{internal ? 'Team only' : 'Public'}</span><ChevronDown className="w-3.5 h-3.5 -mr-0.5 pointer-coarse:hidden" /></button>}
              items={[
                { label: 'Public', hint: 'Your team and the client', icon: Globe, checked: !internal, onClick: () => setInternal(false) },
                { label: 'Team only', hint: 'The client never sees it', icon: Lock, checked: internal, onClick: () => setInternal(true) }
              ]} />
          )}
          <button type="submit" disabled={!ready} aria-label={reply ? 'Send reply' : 'Send comment'} title="Send (Enter)" className="w-10 h-9 pointer-coarse:h-11 pointer-coarse:w-11 shrink-0 rounded-lg bg-purple hover:bg-[#6D28D9] text-white flex items-center justify-center disabled:bg-white/10 disabled:text-mute-dark transition-colors"><SendHorizontal className={icon} /></button>
        </div>
      )}
    </form>
  );
});
Composer.displayName = 'Composer';

export default Composer;
