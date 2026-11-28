import { setupLEDClock } from './led-clock.ts';

/** Presentation only: no changes to alarm scheduling, shared settings or audio. */
export function setupVisuals(): { update: (now: Date, format: 12 | 24) => void } {
  const toggle = document.getElementById('motion-toggle') as HTMLButtonElement;
  const label = document.getElementById('motion-label')!;
  const update = setupLEDClock();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let paused = reduced.matches;
  function apply(): void {
    document.documentElement.classList.toggle('motion-paused', paused);
    toggle.disabled = reduced.matches;
    toggle.setAttribute('aria-pressed', String(paused));
    toggle.setAttribute('aria-label', paused ? 'Activer les animations' : 'Désactiver les animations');
    label.textContent = reduced.matches ? 'Animations réduites' : paused ? 'Animations en pause' : 'Animations actives';
  }
  toggle.addEventListener('click', () => { paused = !paused; apply(); });
  reduced.addEventListener('change', () => { paused = reduced.matches; apply(); });
  document.addEventListener('visibilitychange', () => {
    document.documentElement.classList.toggle('page-hidden', document.hidden);
  });
  const player = document.getElementById('sleep-player')!;
  new IntersectionObserver(entries => {
    player.dataset.inView = String(entries[0].isIntersecting);
  }).observe(player);
  // Keep existing fragment navigation and its selected state aligned.
  const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('.nav-link'));
  let selected = location.hash || '#main';
  function select(hash: string): void {
    for (const link of links) {
      const active = link.hash === hash;
      link.classList.toggle('active', active);
      if (active) link.setAttribute('aria-current', 'location'); else link.removeAttribute('aria-current');
    }
  }
  for (const link of links) link.addEventListener('click', () => { selected = link.hash; select(selected); });
  window.addEventListener('hashchange', () => { selected = location.hash || '#main'; select(selected); });
  select(selected);
  apply();
  return { update };
}
