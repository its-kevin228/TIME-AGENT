interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
export function setupInstall(notify: (message: string) => void): void {
  let prompt: InstallPrompt | null = null;
  const button = document.getElementById('install-app') as HTMLButtonElement;
  const dialog = document.getElementById('install-dialog') as HTMLDialogElement;
  const standalone = () => matchMedia('(display-mode: standalone)').matches;
  button.hidden = standalone();
  window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); prompt = event as InstallPrompt; });
  window.addEventListener('appinstalled', () => { prompt = null; button.hidden = true; dialog.close(); notify('TIME est installé. Retrouvez-le dans vos applications.'); });
  button.addEventListener('click', async () => {
    if (!prompt) { dialog.showModal(); return; }
    const current = prompt; prompt = null;
    await current.prompt();
    if ((await current.userChoice).outcome === 'accepted') button.hidden = true;
  });
  document.getElementById('close-install')!.addEventListener('click', () => dialog.close());
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    void navigator.serviceWorker.register('/sw.js').catch(() => { notify('Le mode hors connexion n’est pas prêt. TIME reste utilisable avec son serveur.'); });
  }
}
