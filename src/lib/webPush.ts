import { supabase } from './supabase';

const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;

export const isWebPushConfigured = Boolean(vapidPublicKey && vapidPublicKey.trim().length > 10);

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Registers the browser's native Web Push subscription (VAPID)
 * and persists it into Supabase `public.users.push_subscription` — zero Firebase required.
 */
export async function subscribeToWebPush(userId: string): Promise<{
  ok: boolean;
  reason?: string;
}> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { ok: false, reason: 'المتصفح لا يدعم Web Push.' };
  }

  if (!isWebPushConfigured || !vapidPublicKey) {
    return { ok: true, reason: 'تم تفعيل الإشعارات المحلية (أضف VITE_VAPID_PUBLIC_KEY لإشعارات الخلفية).' };
  }

  try {
    const registration = await navigator.serviceWorker.register('/push-sw.js');
    await navigator.serviceWorker.ready;

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey.trim()),
      });
    }

    if (supabase) {
      await supabase
        .from('users')
        .update({ push_subscription: subscription.toJSON(), updated_at: new Date().toISOString() })
        .eq('id', userId);
    }

    return { ok: true };
  } catch {
    return { ok: false, reason: 'تعذر تسجيل اشتراك الإشعارات السحابية.' };
  }
}

/**
 * Calls Supabase Edge Function `send-push` to notify partner in background.
 */
export async function triggerPartnerPush(params: {
  receiverId: string;
  title: string;
  body: string;
  url?: string;
}): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.functions.invoke('send-push', {
      body: params,
    });
  } catch {
    // Non-blocking: Realtime & local notifications still work
  }
}
