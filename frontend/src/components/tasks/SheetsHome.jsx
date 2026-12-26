import React, { useState } from 'react';
import { ListFilter, Search, X } from 'lucide-react';
import { COVER_GRID, CoverCard, CoverSkeleton, ToolMenu } from '../media/cards';
import { useClientCovers } from '../clients/clientCovers';
import EmptyState from '../common/EmptyState';
import SlideTabs from '../ui/tabs';
import { LayoutSwitch, ownerOf, SheetCards, SheetSort, useSheetLayout } from './SheetCards';

// The front of the sheets, like the front of Files: one card per client, and
// General for work without one. Open a card to see that client's sheets, or
// switch to every sheet at once.

const SORTS = { week: 'due this week', name: 'name', open: 'most open' };
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
const sorters = {
  week: (a, b) => (b.late + b.thisWeek) - (a.late + a.thisWeek) || b.open - a.open || byName(a, b),
  name: byName,
  open: (a, b) => b.open - a.open || byName(a, b)
};

export const SheetsHome = ({ places, error, onRetry, onOpen, onSearch, lead, showSheets, onShowSheets, sheets, onAll, onSheet, onNew, onRename, onDelete, viewSwitch }) => {
  const cover = useClientCovers();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('week');
  const [sheetSort, setSheetSort] = useState('opened');
  const [client, setClient] = useState('');
  const [layout, setLayout] = useSheetLayout();
  const owners = Object.fromEntries([['', 'any client'], ...sheets.map((s) => [s.place, ownerOf(s)]).sort((a, b) => a[1].localeCompare(b[1]))]);
  const q = query.trim().toLowerCase();
  const old = (p) => (p.status === 'archived' ? 1 : 0);
  const shown = (places || []).filter((p) => p.name.toLowerCase().includes(q)).sort((a, b) => old(a) - old(b) || sorters[sort](a, b));
  return (
    <>
      <div className="px-4 sm:px-6 lg:px-8 mt-4 shrink-0">
        <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-line">
          <form role="search" onSubmit={(e) => { e.preventDefault(); if (q) onSearch(query.trim()); }} className="relative flex-1 min-w-[180px] max-w-sm">
            <Search className="w-4 h-4 text-mute absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={showSheets ? 'Search sheets and tasks' : 'Search clients and tasks'} aria-label={showSheets ? 'Search sheets and tasks' : 'Search clients and tasks'} className="field !rounded-full !pl-10 [&::-webkit-search-cancel-button]:hidden" />
            {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="absolute right-1 top-1/2 -translate-y-1/2 btn-icon !w-8 !h-8"><X className="w-4 h-4" /></button>}
          </form>
          <span className="ml-auto flex items-center">{viewSwitch}</span>
        </div>
      </div>
      <div className="flex-1 lg:min-h-0 lg:overflow-y-auto px-4 sm:px-6 lg:px-8 pt-4 pb-28">
        <div className="flex flex-wrap items-center gap-x-1 gap-y-2 mb-4">
          <SlideTabs look="pill" label="Show" value={showSheets ? 'sheets' : 'clients'} onChange={(v) => onShowSheets(v === 'sheets')} tabs={[{ id: 'clients', label: 'By client' }, { id: 'sheets', label: 'All sheets' }]} />
          {/* Work of every client at once is still here, just not the first thing. */}
          <button type="button" onClick={onAll} className="btn-quiet btn-sm ml-1">{lead ? 'All tasks' : 'All my tasks'}</button>
          {q && <button type="button" onClick={() => onSearch(query.trim())} className="btn-quiet btn-sm max-w-full"><span className="truncate">Find “{query.trim()}” in tasks</span></button>}
          <span className="ml-auto flex items-center gap-1">
            {!showSheets ? <ToolMenu lead="Sorted by" options={SORTS} value={sort} onChange={setSort} align="right" /> : (
              <>
                {Object.keys(owners).length > 2 && <ToolMenu icon={ListFilter} lead="From" options={owners} value={owners[client] ? client : ''} onChange={setClient} align="right" />}
                <SheetSort value={sheetSort} onChange={setSheetSort} /><LayoutSwitch value={layout} onChange={setLayout} />
              </>
            )}
          </span>
        </div>
        {showSheets ? <SheetCards sheets={sheets} layout={layout} sort={sheetSort} query={query} client={owners[client] ? client : ''} lead={lead} onOpen={onSheet} onNew={onNew} onRename={onRename} onDelete={onDelete} /> : <>
        {error && <div className="mb-4 p-4 rounded-xl border border-bad/30 flex flex-wrap items-center justify-between gap-3" role="alert"><p className="text-body text-ink">{error}</p><button type="button" onClick={onRetry} className="btn-line btn-sm">Try again</button></div>}
        <ul className={COVER_GRID} aria-label="Clients">
          {!places && !error && <CoverSkeleton />}
          {shown.map((p) => (
            <CoverCard key={p.place} onClick={() => onOpen(p.place)} name={p.name} image={cover(p.place)}
              sub={`${p.open ? `${p.open} open task${p.open === 1 ? '' : 's'}` : 'No open tasks'}${old(p) ? ', archived' : ''}`}
              foot={<>{p.late > 0 && <span className="text-bad font-semibold">{p.late} late</span>}{p.late > 0 && p.thisWeek > 0 && ', '}{p.thisWeek > 0 ? <>{p.thisWeek} <span className={p.late ? 'max-sm:sr-only' : ''}>due </span>this week</> : !p.late && 'Nothing due this week'}</>} />
          ))}
        </ul>
        {places && !shown.length && (q
          ? <EmptyState icon={Search} title="No client matches" description="Press Enter to look for it in task names instead." />
          : <EmptyState icon={Search} title="Nothing assigned to you" description="A client shows here once you have a task for them." />)}
        </>}
      </div>
    </>
  );
};

export default SheetsHome;
