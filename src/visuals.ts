/** Presentation only: no changes to alarm scheduling, shared settings or audio. */
export function setupVisuals(): { update: (now: Date) => void } {
  const toggle = document.getElementById('motion-toggle') as HTMLButtonElement;
  const label = document.getElementById('motion-label')!;
  const marker = document.getElementById('orbit-marker')!;
  const progress = document.getElementById('orbit-progress') as unknown as SVGGeometryElement;
  const orbitLength = progress.getTotalLength();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const stage = document.querySelector('.clock-stage')!;
  let paused = reduced.matches;
  let visible = true;
  let frame = 0;

  function update(now: Date): void {
    if (paused || !visible || document.hidden || document.body.classList.contains('night-mode')) return;
    const seconds = now.getSeconds() + now.getMilliseconds() / 1000;
    const point = progress.getPointAtLength(seconds / 60 * orbitLength);
    marker.setAttribute('transform', `translate(${point.x} ${point.y})`);
    progress.setAttribute('stroke-dasharray', `${seconds} 60`);
  }
  function animate(): void {
    if (paused || !visible || document.hidden || document.body.classList.contains('night-mode')) { frame = 0; return; }
    update(new Date());
    frame = requestAnimationFrame(animate);
  }
  function resume(): void { if (!frame) frame = requestAnimationFrame(animate); }
  function apply(): void {
    document.documentElement.classList.toggle('motion-paused', paused);
    toggle.disabled = reduced.matches;
    toggle.setAttribute('aria-pressed', String(paused));
    toggle.setAttribute('aria-label', paused ? 'Activer les animations' : 'Désactiver les animations');
    label.textContent = reduced.matches ? 'Animations réduites' : paused ? 'Animations en pause' : 'Animations actives';
    if (paused) { cancelAnimationFrame(frame); frame = 0; } else resume();
  }
  toggle.addEventListener('click', () => { paused = !paused; apply(); });
  reduced.addEventListener('change', () => { paused = reduced.matches; apply(); });
  document.addEventListener('visibilitychange', () => {
    document.documentElement.classList.toggle('page-hidden', document.hidden);
    if (!document.hidden) resume();
  });
  const observer = new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
    if (visible) resume();
  });
  observer.observe(stage);
  const player = document.getElementById('sleep-player')!;
  new IntersectionObserver(entries => {
    player.dataset.inView = String(entries[0].isIntersecting);
  }).observe(player);
  // The ring pauses when the existing night mode is selected.
  new MutationObserver(() => { resume(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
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
