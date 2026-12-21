export async function showBrowserNotification(
  title: string,
  options: NotificationOptions,
): Promise<void> {
  if (typeof window === "undefined" || !("Notification" in window) || Notification.permission !== "granted") {
    return;
  }
  if ("serviceWorker" in navigator && typeof navigator.serviceWorker.getRegistration === "function") {
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration?.active) {
        await registration.showNotification(title, options);
        return;
      }
    } catch {
      // Fall through to standard Notification API.
    }
  }
  try {
    const notification = new Notification(title, options);
    window.setTimeout(() => notification.close(), 12_000);
  } catch {
    // Some mobile browsers forbid bare Notification constructors; in-app banners stay visible.
  }
}
