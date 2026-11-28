import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/figtree';
import '../style.css';
import { countdown, DAY_NAMES, DAY_SHORT, nextOccurrence, parseAlarms, repeatLabel, SOUNDS, STORAGE_KEY, DEFAULT_AMBIENCE } from './alarm.ts';
import type { Alarm, Preferences, Sound } from './alarm.ts';
import { api } from './api.ts';
import type { SharedState, Mutation, Claim } from './api.ts';
import { AmbiencePlayer } from './ambience.ts';
import { setupInstall } from './install.ts';
import { GentleAudio } from './audio.ts';
import { hydrateIcons, icon } from './icons.ts';
import { setupVisuals } from './visuals.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Élément absent : ${id}`);
  return element as T;
};
hydrateIcons();
const visuals = setupVisuals();
const audio = new GentleAudio();
let alarms: Alarm[] = [];
let preferences: Preferences = { format: 24, night: false };
let connected = false;
let revision = -1;
let versions: Record<string, number> = {};
let migrated = false;
let syncing = false;

const editor = $<HTMLDialogElement>('alarm-editor');
const ringDialog = $<HTMLDialogElement>('ring-dialog');
const form = $<HTMLFormElement>('alarm-form');
const timeInput = $<HTMLInputElement>('alarm-time');
const labelInput = $<HTMLInputElement>('alarm-label');
const soundInput = $<HTMLSelectElement>('alarm-sound');
const volumeInput = $<HTMLInputElement>('alarm-volume');
const gradualInput = $<HTMLInputElement>('alarm-gradual');
let draftId = '';
let editingVersion: number | undefined;
let previewing: 'main' | 'form' | null = null;
let previewTimeout: ReturnType<typeof setTimeout> | undefined;
let toastTimeout: ReturnType<typeof setTimeout> | undefined;
const ringQueue: Claim[] = [];
let ringing: Alarm | null = null;
let ringingEvent: string | null = null;
let ringSilent = false;
let finishing = false;
let checking = false;
let wakeLock: WakeLockSentinel | null = null;
let wantAwake = false;

const ambience = new AmbiencePlayer({
  onSettings: settings => { void savePreferences({ ...preferences, ambience: settings }); },
  onPlay: async () => {
    await audio.unlock();
    if ('wakeLock' in navigator) { wantAwake = true; void requestWakeLock(); }
  },
  notify: message => toast(message),
});
setupInstall(toast);
let cinemaMode = false;
async function enterCinema(): Promise<void> {
  cinemaMode = true; document.body.classList.add('cinema-mode'); $('exit-cinema').hidden = false;
  $('cinema-mode').innerHTML = icon('minimize') + 'Vue normale';
  if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
    try { await document.documentElement.requestFullscreen(); } catch { toast('Affichage agrandi activé. Le navigateur ne permet pas le plein écran ici.'); }
  }
}
async function exitCinema(): Promise<void> {
  cinemaMode = false; document.body.classList.remove('cinema-mode'); $('exit-cinema').hidden = true;
  $('cinema-mode').innerHTML = icon('maximize') + 'Grand écran';
  if (document.fullscreenElement) { try { await document.exitFullscreen(); } catch { /* The local display mode has already exited. */ } }
}
$('cinema-mode').addEventListener('click', () => { if (cinemaMode) void exitCinema(); else void enterCinema(); });
$('exit-cinema').addEventListener('click', () => { void exitCinema(); });

function escapeHTML(value: string): string {
  return value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
function toast(message: string): void {
  clearTimeout(toastTimeout);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimeout = setTimeout(() => { $('toast').hidden = true; }, 5500);
}
function connection(ok: boolean): void {
  connected = ok;
  $('connection-error').hidden = ok;
  for (const id of ['add-alarm', 'add-first']) $<HTMLButtonElement>(id).disabled = !ok;
}
function acceptState(state: SharedState): void {
  connection(true);
  if (state.revision < revision) return;
  const changed = state.revision !== revision;
  revision = state.revision;
  alarms = state.alarms;
  versions = state.versions;
  preferences = state.preferences;
  if (changed) { applyPreferences(); renderAlarms(); }
  if (state.missed) toast('Une alarme est passée pendant votre absence. Les répétitions sont reprogrammées.');
}
async function sync(): Promise<void> {
  if (syncing) return;
  syncing = true;
  try {
    let state = await api<SharedState>('state');
    if (!migrated) {
      let legacy: Alarm[] = [];
      let already = false;
      try { legacy = parseAlarms(localStorage.getItem(STORAGE_KEY)); already = localStorage.getItem('time.migrated.' + state.installationId) === 'yes'; } catch { /* No legacy browser data. */ }
      if (!already && legacy.length) {
        const result = await api<Mutation>('import', 'POST', { alarms: legacy });
        state = result.state;
        if (result.imported) toast(`${result.imported} alarme(s) transférée(s) vers le stockage partagé.`);
      }
      try { localStorage.setItem('time.migrated.' + state.installationId, 'yes'); } catch { /* No local storage is needed to use the server. */ }
      migrated = true;
    }
    acceptState(state);
  } catch { connection(false); }
  finally { syncing = false; }
}
function reportError(error: unknown): void {
  toast(error instanceof Error ? error.message : 'Le serveur est indisponible. Réessayez.');
  void sync();
}
async function savePreferences(next: Preferences): Promise<void> {
  try { acceptState((await api<Mutation>('preferences', 'POST', { preferences: next })).state); }
  catch (error) { applyPreferences(); reportError(error); }
}
function updateClock(): void {
  ambience.setDucked(!!ringing || previewing !== null);
  const now = new Date();
  visuals.update(now, preferences.format);
  const h = now.getHours();
  $('hours').textContent = String(preferences.format === 12 ? (h % 12 || 12) : h).padStart(2, '0');
  $('minutes').textContent = String(now.getMinutes()).padStart(2, '0');
  $('seconds').textContent = String(now.getSeconds()).padStart(2, '0');
  $('period').textContent = h >= 12 ? 'PM' : 'AM';
  $('period').hidden = preferences.format === 24;
  $('clock').setAttribute('aria-label', now.toLocaleTimeString('fr-FR', { hour12: preferences.format === 12 }));
  $('clock').setAttribute('datetime', now.toISOString());
  $('date').textContent = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  document.title = ringing ? 'Il est l’heure — TIME' : `${now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', hour12: preferences.format === 12 })} — TIME`;
  const next = alarms.filter(a => a.enabled).sort((a, b) => a.nextAt - b.nextAt)[0];
  $('next-pill').classList.toggle('has-alarm', !!next);
  $('next-pill').querySelector('[data-icon]')!.innerHTML = icon(next ? 'alarm' : 'feather');
  $('next-summary').textContent = next ? `Prochain réveil à ${new Date(next.nextAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}, ${countdown(next.nextAt, now.getTime())}` : 'Un peu de calme. Tout simplement.';
  $('audio-notice').hidden = !alarms.some(a => a.enabled) || audio.ready;
  if (ringing) $('ring-enable').hidden = audio.ready && !ringSilent;
}
function applyPreferences(): void {
  document.body.classList.toggle('night-mode', preferences.night);
  $('focus-mode').setAttribute('aria-pressed', String(preferences.night));
  $('focus-mode').setAttribute('aria-label', preferences.night ? 'Quitter le mode nuit' : 'Activer le mode nuit');
  $('exit-night').hidden = !preferences.night;
  $('format-24').setAttribute('aria-pressed', String(preferences.format === 24));
  $('format-12').setAttribute('aria-pressed', String(preferences.format === 12));
  ambience.applySettings(preferences.ambience ?? DEFAULT_AMBIENCE);
  updateClock();
}
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
$('timezone').textContent = zone.split('/').at(-1)!.replaceAll('_', ' ') + ' / ' + (new Intl.DateTimeFormat('fr-FR', { timeZoneName: 'shortOffset' }).formatToParts(new Date()).find(p => p.type === 'timeZoneName')?.value ?? 'Heure locale');
function renderAlarms(): void {
  $('alarm-count').textContent = String(alarms.filter(a => a.enabled).length);
  $('list-count').textContent = String(alarms.length);
  $('empty-state').hidden = alarms.length > 0;
  $('alarm-list').innerHTML = alarms.map(a => `<article class="alarm-row ${a.enabled ? '' : 'is-disabled'}" data-alarm="${escapeHTML(a.id)}"><button type="button" class="alarm-detail" data-action="edit" aria-label="Modifier ${escapeHTML(a.label)} à ${a.time}"><span class="alarm-hour">${a.time}<span class="alarm-label">${escapeHTML(a.label)}</span></span><span class="alarm-description"><span>${repeatLabel(a.days)}</span><span>${icon('music')}${SOUNDS[a.sound]}${a.gradual ? ' / progressif' : ''}</span></span></button><div class="alarm-actions"><button type="button" class="icon-button delete-alarm" data-action="delete" aria-label="Supprimer ${escapeHTML(a.label)} à ${a.time}">${icon('trash')}</button><button type="button" class="alarm-switch" role="switch" aria-checked="${a.enabled}" data-action="toggle" aria-label="${a.enabled ? 'Désactiver' : 'Activer'} ${escapeHTML(a.label)} à ${a.time}"><span></span></button></div></article>`).join('');
  updateClock();
}
function stopPreview(): void {
  clearTimeout(previewTimeout);
  if (previewing) audio.stop();
  previewing = null;
  $('preview-main').innerHTML = icon('play');
  $('preview-main').setAttribute('aria-pressed', 'false');
  $('preview-main').setAttribute('aria-label', 'Écouter la sonnerie Aube');
  $('preview-form').innerHTML = `${icon('play')}<span>Écouter</span>`;
  $('preview-form').setAttribute('aria-pressed', 'false');
}
async function preview(location: 'main' | 'form'): Promise<void> {
  if (previewing === location) { stopPreview(); return; }
  stopPreview();
  previewing = location;
  const button = $(location === 'main' ? 'preview-main' : 'preview-form');
  button.setAttribute('aria-pressed', 'true');
  button.innerHTML = icon('stop') + (location === 'form' ? '<span>Arrêter</span>' : '');
  if (location === 'main') button.setAttribute('aria-label', 'Arrêter la sonnerie');
  try {
    await audio.play(location === 'main' ? 'dawn' : soundInput.value as Sound, location === 'main' ? 50 : Number(volumeInput.value), false, true);
    if (previewing !== location) return;
    previewTimeout = setTimeout(stopPreview, 8000);
    updateClock();
  } catch { stopPreview(); toast('Le son est bloqué. Autorisez le son pour cette page, puis réessayez.'); }
}
$('preview-main').addEventListener('click', () => { void preview('main'); });
$('preview-form').addEventListener('click', () => { void preview('form'); });
soundInput.addEventListener('change', stopPreview);
volumeInput.addEventListener('input', () => { $('volume-output').textContent = `${volumeInput.value} %`; stopPreview(); });
$('days').innerHTML = [1, 2, 3, 4, 5, 6, 0].map(d => `<label class="day-label"><input type="checkbox" name="day" value="${d}" aria-label="${DAY_NAMES[d]}"/><span>${DAY_SHORT[d]}</span></label>`).join('');
function selectedDays(): number[] { return [...form.querySelectorAll<HTMLInputElement>('input[name="day"]:checked')].map(i => Number(i.value)); }
$('days').addEventListener('change', () => { const days = selectedDays(); $('repeat-description').textContent = days.length ? repeatLabel(days) : 'Une seule fois, à la prochaine occurrence.'; });
function openEditor(alarm?: Alarm): void {
  if (ringing || !connected) return;
  stopPreview(); form.reset();
  draftId = alarm?.id ?? crypto.randomUUID();
  editingVersion = alarm ? versions[alarm.id] : undefined;
  $('editor-title').textContent = alarm ? 'Modifier l’alarme' : 'Nouvelle alarme';
  timeInput.value = alarm?.time ?? '07:00'; labelInput.value = alarm?.label ?? '';
  soundInput.value = alarm?.sound ?? 'dawn'; volumeInput.value = String(alarm?.volume ?? 60);
  $('volume-output').textContent = `${volumeInput.value} %`; gradualInput.checked = alarm?.gradual ?? true;
  form.querySelectorAll<HTMLInputElement>('input[name="day"]').forEach(i => { i.checked = alarm?.days.includes(Number(i.value)) ?? false; });
  $('repeat-description').textContent = alarm?.days.length ? repeatLabel(alarm.days) : 'Une seule fois, à la prochaine occurrence.';
  $('form-error').textContent = ''; editor.showModal(); timeInput.focus();
}
function closeEditor(): void { stopPreview(); editor.close(); }
for (const id of ['add-alarm', 'add-first']) $(id).addEventListener('click', () => openEditor());
for (const id of ['close-editor', 'cancel-editor']) $(id).addEventListener('click', closeEditor);
editor.addEventListener('cancel', stopPreview);
editor.addEventListener('click', event => {
  if (event.target !== editor) return;
  const r = editor.getBoundingClientRect();
  if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) closeEditor();
});
form.addEventListener('submit', async event => {
  event.preventDefault(); if (!form.reportValidity()) return;
  const save = $<HTMLButtonElement>('save-alarm'); if (save.disabled) return;
  save.disabled = true; save.setAttribute('aria-busy', 'true'); $('form-error').textContent = '';
  try {
    stopPreview(); await audio.unlock();
    const days = selectedDays();
    const alarm: Alarm = {
      id: draftId, time: timeInput.value, label: labelInput.value.trim() || 'Réveil en douceur', days,
      sound: soundInput.value as Sound, volume: Number(volumeInput.value), gradual: gradualInput.checked,
      enabled: true, nextAt: nextOccurrence(timeInput.value, days),
    };
    const result = await api<Mutation>('alarms', 'POST', { alarm, version: editingVersion });
    acceptState(result.state); closeEditor();
    toast(`Alarme enregistrée sur le PC à ${alarm.time}.`);
  } catch (error) { $('form-error').textContent = error instanceof Error ? error.message : 'Impossible d’enregistrer l’alarme. Réessayez.'; }
  finally { save.disabled = false; save.removeAttribute('aria-busy'); }
});
$('alarm-list').addEventListener('click', async event => {
  const button = (event.target as Element).closest<HTMLButtonElement>('button[data-action]');
  const id = button?.closest<HTMLElement>('[data-alarm]')?.dataset.alarm;
  if (!button || !id || button.disabled) return;
  const alarm = alarms.find(a => a.id === id); if (!alarm) return;
  if (button.dataset.action === 'edit') { openEditor(alarm); return; }
  const version = versions[id];
  button.disabled = true;
  try {
    if (button.dataset.action === 'delete') {
      if (!confirm(`Supprimer l’alarme « ${alarm.label} » à ${alarm.time} ?`)) return;
      acceptState((await api<Mutation>('alarms/' + encodeURIComponent(id), 'DELETE', { version })).state);
      toast('Alarme supprimée.');
    } else {
      const enable = !alarm.enabled;
      if (enable) await audio.unlock();
      acceptState((await api<Mutation>('alarms', 'POST', { alarm: { ...alarm, enabled: enable }, version })).state);
    }
  } catch (error) { reportError(error); }
  finally { button.disabled = false; }
});
async function enableAudio(): Promise<void> {
  try {
    await audio.unlock(); updateClock();
    if (ringing) { await audio.play(ringing.sound, ringing.volume, ringing.gradual); ringSilent = false; updateClock(); }
    else toast('Le son est activé pour vos alarmes.');
  } catch { toast('Autorisez le son pour cette page dans les réglages de votre navigateur.'); }
}
$('enable-audio').addEventListener('click', () => { void enableAudio(); });
$('ring-enable').addEventListener('click', () => { void enableAudio(); });
function showNextRing(): void {
  if (ringing || !ringQueue.length) return;
  const claim = ringQueue.shift()!;
  ringing = claim.alarm; ringingEvent = claim.eventId;
  ringSilent = false;
  if (editor.open) closeEditor();
  stopPreview();
  $('ring-time').textContent = new Date(ringing.nextAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  $('ring-label').textContent = ringing.label; $('ring-enable').hidden = audio.ready;
  ringDialog.showModal();
  if (audio.ready) void audio.play(ringing.sound, ringing.volume, ringing.gradual).catch(() => { $('ring-enable').hidden = false; });
  updateClock();
}
async function endRing(snooze: boolean): Promise<void> {
  if (!ringing || !ringingEvent || finishing) return;
  finishing = true;
  // Stopping sound must remain possible even if the server goes offline.
  audio.stop(); ringSilent = true;
  for (const id of ['stop-alarm', 'snooze-alarm']) $<HTMLButtonElement>(id).disabled = true;
  try {
    const result = await api<Mutation>('events/' + encodeURIComponent(ringingEvent), 'POST', { action: snooze ? 'snooze' : 'dismiss' });
    ringing = null; ringingEvent = null; ringDialog.close();
    acceptState(result.state);
    if (snooze) toast('Encore un peu de douceur. Rappel dans 5 minutes.');
    showNextRing();
  } catch (error) {
    if (!snooze) {
      // Claiming already persisted the one-shot disable or recurring advance.
      ringing = null; ringingEvent = null; ringDialog.close();
      toast('Son arrêté. Le serveur est temporairement inaccessible.');
      showNextRing();
    } else {
      reportError(error);
      $('ring-enable').hidden = false;
    }
  }
  finally {
    finishing = false;
    for (const id of ['stop-alarm', 'snooze-alarm']) $<HTMLButtonElement>(id).disabled = false;
  }
}
$('stop-alarm').addEventListener('click', () => { void endRing(false); });
$('snooze-alarm').addEventListener('click', () => { void endRing(true); });
ringDialog.addEventListener('cancel', event => { event.preventDefault(); void endRing(false); });
async function checkAlarms(): Promise<void> {
  // Only an audio-enabled browser claims a ring. SQLite arbitrates across browsers.
  if (checking || !connected || !audio.ready || !alarms.some(a => a.enabled && a.nextAt <= Date.now())) return;
  checking = true;
  try {
    for (const alarm of alarms.filter(a => a.enabled && a.nextAt <= Date.now())) {
      const result = await api<Mutation>('alarms/' + encodeURIComponent(alarm.id) + '/claim', 'POST', { nextAt: alarm.nextAt });
      acceptState(result.state);
      if (result.claim) ringQueue.push(result.claim);
    }
    showNextRing();
  } catch (error) { reportError(error); }
  finally { checking = false; }
}
for (const format of [12, 24] as const) $(`format-${format}`).addEventListener('click', () => { void savePreferences({ ...preferences, format }); });
function setNight(night: boolean): void { void savePreferences({ ...preferences, night }); }
$('focus-mode').addEventListener('click', () => setNight(!preferences.night));
$('exit-night').addEventListener('click', () => setNight(false));
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (cinemaMode && !editor.open && !ringDialog.open) void exitCinema();
  if (previewing) stopPreview();
  if (preferences.night && !editor.open && !ringDialog.open) setNight(false);
});
$('fullscreen').addEventListener('click', () => { void enterCinema(); });
document.addEventListener('fullscreenchange', () => { if (cinemaMode && !document.fullscreenElement) void exitCinema(); });
function updateWakeLock(): void {
  const active = !!wakeLock && !wakeLock.released;
  $('stay-awake').setAttribute('aria-pressed', String(active));
  $('awake-label').textContent = active ? 'Écran maintenu éveillé' : 'Garder l’écran éveillé';
}
async function requestWakeLock(): Promise<void> {
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; updateWakeLock(); });
    updateWakeLock();
  } catch { wantAwake = false; updateWakeLock(); toast('L’écran ne peut pas rester éveillé ici. Vérifiez les réglages de veille de votre appareil.'); }
}
$('stay-awake').addEventListener('click', async () => {
  if (!('wakeLock' in navigator)) { toast('Cette option n’est pas disponible. Désactivez la veille dans les réglages de votre appareil.'); return; }
  wantAwake = !wantAwake;
  if (wantAwake) await requestWakeLock();
  else { await wakeLock?.release(); wakeLock = null; updateWakeLock(); }
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (wantAwake && !wakeLock) void requestWakeLock();
  updateClock(); void checkAlarms();
});
window.addEventListener('pagehide', () => { audio.stop(); });
applyPreferences(); renderAlarms(); connection(false); void sync();
setInterval(() => { void sync(); }, 1000);
setInterval(() => { updateClock(); void checkAlarms(); }, 500);
