/**
 * Supabase Edge Function: send-push (100% Pure Supabase + Standard Web Push VAPID — No Firebase!)
 *
 * Setup:
 *   1. Generate VAPID keys once:  npx web-push generate-vapid-keys
 *   2. Set Supabase secrets:
 *        supabase secrets set VAPID_PUBLIC_KEY=...
 *        supabase secrets set VAPID_PRIVATE_KEY=...
 *        supabase secrets set VAPID_SUBJECT=mailto:admin@rafeek.app
 *   3. Deploy:
 *        supabase functions deploy send-push
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface PushRequestBody {
  receiverId: string;
  title: string;
  body: string;
  url?: string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
    const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
    const vapidSubject = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@rafeek.app';

    const { receiverId, title, body, url = '/' } = (await req.json()) as PushRequestBody;

    if (!receiverId || !title || !body) {
      return new Response(JSON.stringify({ error: 'Missing receiverId, title, or body' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!vapidPublicKey || !vapidPrivateKey) {
      return new Response(JSON.stringify({ sent: false, reason: 'VAPID secrets not configured' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: receiver, error } = await adminClient
      .from('users')
      .select('push_subscription')
      .eq('id', receiverId)
      .single();

    if (error || !receiver?.push_subscription) {
      return new Response(
        JSON.stringify({ sent: false, reason: 'No Web Push subscription for receiver' }),
        {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

    await webpush.sendNotification(
      receiver.push_subscription,
      JSON.stringify({ title, body, url })
    );

    return new Response(JSON.stringify({ sent: true }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ sent: false, error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
