import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { AlertCircle, Check, Clapperboard, ExternalLink, Trash2, Undo2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useNotifications } from '../../context/NotificationContext';
import { Card, Problem, Tag, Waiting } from '../../components/common/kit';
import { StorageBar } from '../../components/common/StorageMeter';
import Avatar from '../../components/common/Avatar';
import { ClientMark } from '../../components/clients/clientUtils';
import { FileTile } from '../../components/files/fileUtils';
import { DropMenu } from '../../components/ui/menu';
import { SlideTabs } from '../../components/ui/tabs';
import { confirmDialog } from '../../components/ui/dialog';
import { levelOf, sizeText, storageService } from '../../services/storageService';
import fileService from '../../services/fileService';
import reviewService from '../../services/reviewService';

// Owner only: how much of the plan's space is used, what uses it, and the
// files worth deleting first.

const KINDS = [
  ['videos', 'Review videos', 'The newest version of each'],
  ['versions', 'Old versions', 'A newer version came after these'],
  ['files', 'Files', 'Everything in the file library'],
  ['sheets', 'Sheets', 'The rows in your sheets'],
  ['comments', 'On comments', 'Files and voice notes'],
  ['unfinished', 'Unfinished uploads', 'Uploads still running, or that stopped halfway']
];
const TOP = 10;
const count = ({ files, rows }) => (files || !rows ? `${files} file${files === 1 ? '' : 's'}` : `${rows} sheet row${rows === 1 ? '' : 's'}`);
const rupees = (n) => (n ? `₹${n.toLocaleString('en-IN')} a month` : 'Free');

export const StoragePage = () => {
  const { showToast } = useNotifications();
  const [data, setData] = useState(null);
  const [deleted, setDeleted] = useState([]);
  const [error, setError] = useState('');
  const [list, setListState] = useState('biggest');
  const [all, setAll] = useState(false);
  const setList = (id) => { setListState(id); setAll(false); };

  const load = useCallback(async () => {
    try { const [overview, bin] = await Promise.all([storageService.overview(), storageService.deleted()]); setData(overview); setDeleted(bin.items); setError(''); } catch (err) { setError(err.message || 'Storage did not load.'); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const remove = async (f) => {
    const video = f.kind !== 'files';
    const name = video ? `version ${f.version} of ${f.name}` : f.name;
    const body = !video ? 'It also goes from any task it’s attached to.'
      : f.onlyVersion ? 'It is the only version, so the whole video goes, with its comments.'
        : 'The comments on that version go too. Other versions stay.';
    const after = f.kind === 'unfinished' ? '' : ` It waits in Recently deleted for 7 days. Its ${sizeText(f.bytes)} is free once you empty that.`;
    if (!(await confirmDialog({ title: `Delete ${name}?`, body: `${body}${after}`, action: 'Delete', danger: true }))) return;
    try {
      const res = await (video ? reviewService.deleteAsset(f.id) : fileService.deleteFile(f.id));
      showToast(res.message || 'Deleted', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
    load();
  };

  if (!data) return <div className="max-w-[1280px]"><h1 className="page-title mb-6">Storage</h1>{error ? <Problem message={error} onRetry={load} /> : <Waiting />}</div>;

  const { used, limit } = data;
  const level = levelOf(data);
  const plan = data.plans.find((p) => p.id === data.plan);
  const kinds = KINDS.filter(([id]) => data.kinds[id] || !['comments', 'unfinished'].includes(id));
  const old = data.kinds.versions?.bytes || 0;
  const rows = data[list];

  return (
    <div className="space-y-4 sm:space-y-6 max-w-[1280px]">
      <h1 className="page-title">Storage</h1>
      {error && <Problem message={error} onRetry={load} />}

      <Card>
        <h2 className="text-body font-normal tracking-normal text-mute">Used by you and your team</h2>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-3">
          <span className="text-[44px] sm:text-[56px] leading-none font-semibold tracking-[-0.04em]">{sizeText(used)}</span>
          <span className="text-section text-mute">of {sizeText(limit)}</span>
        </p>
        <StorageBar used={used} limit={limit} className="mt-6 h-3" />
        <p className="mt-3 flex flex-wrap justify-between gap-x-6 gap-y-1 text-body text-mute">
          <span className="num">{used < limit ? `${sizeText(limit - used)} left on the ${plan.name} plan` : `Nothing left on the ${plan.name} plan`}</span>
          <span className="num">{sizeText(data.addedLately)} added in the last 30 days</span>
        </p>
        {level !== 'ok' && (
          <p role="status" className="mt-4 rounded-xl bg-bad-soft px-4 py-3 flex items-start gap-2.5 text-body text-ink">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-bad" aria-hidden="true" />
            <span>{level === 'full' ? 'New uploads are stopped until you make room.' : 'Once it’s full, nobody can upload.'} {data.deleted > 0 ? `Emptying Recently deleted would free ${sizeText(data.deleted)}.` : old > 0 ? `Deleting old versions would free ${sizeText(old)}.` : 'Delete files you no longer need below.'}</span>
          </p>
        )}
        <dl className="mt-6 pt-5 border-t border-line grid grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-x-6 gap-y-5">
          {kinds.map(([id, label, note]) => (
            <div key={id}>
              <dt className="text-body text-mute">{label}</dt>
              <dd className="num mt-0.5 text-[20px] leading-7 font-semibold">{sizeText(data.kinds[id]?.bytes)}</dd>
              <dd className="text-small text-mute">{note}</dd>
            </div>
          ))}
          {data.deleted > 0 && (
            <div>
              <dt className="text-body text-mute">Recently deleted</dt>
              <dd className="num mt-0.5 text-[20px] leading-7 font-semibold">{sizeText(data.deleted)}</dd>
              <dd className="text-small text-mute">Empty it to free this space</dd>
            </div>
          )}
        </dl>
      </Card>

      <div className="grid lg:grid-cols-2 gap-4 sm:gap-6 items-start">
        <Shares title="By client" rows={data.clients} total={used}
          name={(r) => r.name || 'No client'} icon={(r) => <ClientMark client={{ id: r.id || 'none', name: r.name || 'No client' }} size={32} />} to={(r) => (r.id ? `/clients/${r.id}` : null)} />
        <Shares title="By person" rows={data.people} total={used}
          name={(r) => r.name || 'Former member'} icon={(r) => <Avatar name={r.name || '?'} src={r.avatarUrl} size={32} />} to={() => null} />
      </div>

      <Card title="Make room" note={list === 'old' ? 'A newer version came after these, or the upload never finished.' : 'The largest videos and files.'}>
        <SlideTabs look="pill" label="Show" value={list} onChange={setList} className="mb-4" tabs={[{ id: 'biggest', label: 'Largest' }, { id: 'old', label: 'Old versions' }]} />
        {!rows.length ? <p className="text-body text-mute">{list === 'old' ? 'No old versions to clear.' : 'Nothing uploaded yet.'}</p> : (
          <ul className="divide-y divide-line -my-2.5">
            {(all ? rows : rows.slice(0, TOP)).map((f) => <Row key={f.id} f={f} onRemove={() => remove(f)} />)}
          </ul>
        )}
        {rows.length > TOP && <button type="button" onClick={() => setAll((v) => !v)} className="btn-quiet btn-sm mt-3 -ml-3">{all ? 'Show fewer' : `Show ${rows.length - TOP} more`}</button>}
      </Card>

      <RecentlyDeleted items={deleted} onChanged={load} />

      <Card title="Plans" note="Paid plans can’t be bought in Velnox yet.">
        <ul className="grid sm:grid-cols-3 gap-3">
          {data.plans.map((p) => (
            <li key={p.id} aria-current={p.id === data.plan || undefined} className={cn('rounded-xl border p-4', p.id === data.plan ? 'border-purple bg-purple-soft' : 'border-line')}>
              <p className="flex items-center justify-between gap-2 min-h-6 text-read font-semibold">{p.name}{p.id === data.plan && <Tag tone="purple" icon={Check}>Your plan</Tag>}</p>
              <p className="mt-2 text-title font-semibold tracking-[-0.03em]">{p.gb} GB</p>
              <p className="num text-body text-mute">{rupees(p.price)}</p>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
};

const KIND = { project: 'Review project', folder: 'Review folder', video: 'Video', version: 'Video version', files: 'Files', tasks: 'Tasks' };
const RecentlyDeleted = ({ items, onChanged }) => {
  const { showToast } = useNotifications();
  const [busy, setBusy] = useState('');
  const [all, setAll] = useState(false);
  const act = async (id, work) => {
    setBusy(id);
    try { showToast((await work()).message, 'success'); } catch (err) { showToast(err.message, 'error'); }
    await onChanged();
    setBusy('');
  };
  const total = items.reduce((n, d) => n + d.bytes, 0);
  const forGood = async (d) => {
    const ok = await confirmDialog(d
      ? { title: `Delete ${d.name} for good?`, body: `Nobody can bring it back after this.${d.bytes ? ` It frees ${sizeText(d.bytes)}.` : ''}`, action: 'Delete for good', danger: true }
      : { title: 'Empty Recently deleted?', body: `${items.length === 1 ? 'The one thing' : `All ${items.length} things`} in it can’t be brought back after this.${total ? ` It frees ${sizeText(total)}.` : ''}`, action: 'Empty it', danger: true });
    if (ok) act(d?.id || 'all', () => storageService.deleteForGood(d?.id));
  };
  return (
    <Card title="Recently deleted" note="You can bring these back for 7 days. They still count towards your storage until then."
      action={items.length > 0 && <button type="button" onClick={() => forGood()} disabled={!!busy} className="btn-line btn-sm">Empty</button>}>
      {!items.length ? <p className="text-body text-mute">Nothing here. Deleted videos, files and tasks wait here for 7 days.</p> : (
        <ul className="divide-y divide-line -my-2.5">
          {(all ? items : items.slice(0, FEW)).map((d) => (
            <li key={d.id} className="py-2.5 flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-read font-semibold">{d.name}</p>
                <p className="truncate text-small text-mute">{[KIND[d.kind], d.by && `deleted by ${d.by}`, `gone ${format(new Date(d.goneAt), 'd MMM')}`].filter(Boolean).join(', ')}</p>
              </div>
              {d.bytes > 0 && <span className="num shrink-0 text-body font-semibold max-sm:hidden">{sizeText(d.bytes)}</span>}
              <button type="button" onClick={() => act(d.id, () => storageService.restore(d.id))} disabled={!!busy} aria-label={`Bring back ${d.name}`} className="btn-line btn-sm shrink-0"><Undo2 className="w-4 h-4" /> {busy === d.id ? 'Working…' : 'Bring back'}</button>
              <DropMenu label={`More for ${d.name}`} items={[{ label: 'Delete for good', icon: Trash2, danger: true, onClick: () => forGood(d) }]} />
            </li>
          ))}
        </ul>
      )}
      {items.length > FEW && <button type="button" onClick={() => setAll((v) => !v)} className="btn-quiet btn-sm mt-3 -ml-3">{all ? 'Show fewer' : `Show all ${items.length}`}</button>}
    </Card>
  );
};

const FEW = 6;
const Shares = ({ title, rows, total, name, icon, to }) => {
  const [all, setAll] = useState(false);
  return (
    <Card title={title}>
      {!rows.length ? <p className="text-body text-mute">Nothing uploaded yet.</p> : (
        <ul className="space-y-4">
          {(all ? rows : rows.slice(0, FEW)).map((r, i) => {
            const label = <span className="truncate text-read font-semibold">{name(r)}</span>;
            return (
              <li key={r.id || i} className="flex items-center gap-3">
                {icon(r)}
                <div className="min-w-0 flex-1">
                  <p className="flex items-baseline justify-between gap-3">
                    {to(r) ? <Link to={to(r)} className="min-w-0 flex hover:text-purple-deep">{label}</Link> : label}
                    <span className="num shrink-0 text-body"><span className="text-mute">{count(r)}</span><span className="inline-block min-w-[72px] text-right font-semibold">{sizeText(r.bytes)}</span></span>
                  </p>
                  <StorageBar used={r.bytes} limit={total} className="mt-1.5 h-1.5" />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {rows.length > FEW && <button type="button" onClick={() => setAll((v) => !v)} className="btn-quiet btn-sm mt-3 -ml-3">{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
    </Card>
  );
};

const Row = ({ f, onRemove }) => {
  const navigate = useNavigate();
  const { showToast } = useNotifications();
  const video = f.kind !== 'files';
  const open = () => (video ? navigate(`/reviews/item/${f.itemId}`) : fileService.open(`/api/files/${f.id}`, f.name).catch((err) => showToast(err.message, 'error')));
  return (
    <li className="py-2.5 flex items-center gap-3">
      {video
        ? <span className="w-10 h-10 shrink-0 rounded-lg bg-purple-soft text-purple-deep flex items-center justify-center"><Clapperboard className="w-[18px] h-[18px]" aria-hidden="true" /></span>
        : <FileTile file={{ name: f.name, kind: 'upload' }} />}
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2"><button type="button" onClick={open} className="truncate text-read font-semibold text-left hover:text-purple-deep">{f.name}</button>{video && <Tag className="shrink-0">v{f.version}</Tag>}</p>
        <p className="truncate text-small text-mute">{[f.kind === 'unfinished' && 'Upload not finished', f.clientName, f.by, format(new Date(f.at), 'd MMM yyyy')].filter(Boolean).join(', ')}</p>
      </div>
      <span className="num shrink-0 text-body font-semibold">{sizeText(f.bytes)}</span>
      <DropMenu label={`More for ${f.name}`} items={[
        { label: 'Open', icon: ExternalLink, onClick: open },
        'line',
        { label: 'Delete', icon: Trash2, danger: true, onClick: onRemove }
      ]} />
    </li>
  );
};

export default StoragePage;
