import React from 'react';

// The main script's address changes with every release.
const entryOf = (doc) => doc.querySelector('script[type="module"][src*="/assets/"]')?.getAttribute('src') || null;

// Whether the site has a newer version than the one running in this tab.
const hasNewVersion = async () => {
  const running = entryOf(document);
  if (!running) return false; // development
  // The "?" keeps the offline cache from answering with an old copy.
  const res = await fetch(`/?version-check=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) return false;
  const latest = entryOf(new DOMParser().parseFromString(await res.text(), 'text/html'));
  return !!latest && latest !== running;
};

// One automatic reload at a time, so a page that keeps failing can't loop.
const RELOADED = 'velnox_reloaded_at';
const reloadOnce = () => {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED) || 0) < 30_000) return;
    sessionStorage.setItem(RELOADED, String(Date.now()));
  } catch {
    return; // no storage: leave it to the button
  }
  window.location.reload();
};

// A new release replaces the files behind each page. A tab opened before it
// can't load the next page, so it reloads itself to get the new version.
// Anything else that breaks a page shows a message instead of a blank screen.
// It clears when `resetKey` (the address) changes.
export class PageGuard extends React.Component {
  state = { error: null, checking: false };

  static getDerivedStateFromError(error) {
    return { error, checking: true };
  }

  componentDidCatch(error) {
    window.reportError?.(error); // so error tracking sees it
    this.check([0, 2000, 4000]); // a release takes a few seconds to arrive everywhere
  }

  componentDidUpdate(prev) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null, checking: false });
  }

  componentWillUnmount() { this.gone = true; }

  async check(waits) {
    const { error } = this.state;
    for (const ms of waits) {
      if (ms) await new Promise((resolve) => setTimeout(resolve, ms));
      if (this.gone || this.state.error !== error) return;
      if (await hasNewVersion().catch(() => false)) { reloadOnce(); break; }
    }
    if (!this.gone) this.setState({ checking: false });
  }

  render() {
    if (!this.state.error) return this.props.children;
    if (this.state.checking) return this.props.fallback;
    return (
      <div role="alert" className="min-h-[50vh] flex flex-col items-center justify-center px-6 text-center">
        <h1 className="text-section font-semibold text-ink">This page didn’t load</h1>
        <p className="mt-1 text-body text-mute max-w-sm">Check your connection, then reload. Your saved work is safe.</p>
        <button type="button" onClick={() => window.location.reload()} className="btn-ink mt-5">Reload</button>
      </div>
    );
  }
}

export default PageGuard;
