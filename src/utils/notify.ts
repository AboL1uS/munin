export const canNotify = () => typeof Notification !== 'undefined' && Notification.permission === 'granted';

export function showNotification(title: string, body: string) {
  if (!canNotify()) return;
  try {
    const n = new Notification(title, { body });
    n.onclick = () => window.munin?.showWindow();
  } catch (e) {
    console.debug('Уведомление не показалось:', e);
  }
}
