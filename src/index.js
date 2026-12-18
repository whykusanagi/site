/**
 * API Worker for whykusanagi.xyz
 *
 * API-only. The apex HTML/assets are served directly by the whykusanagi Pages
 * project (custom domain); security headers come from the Pages `_headers` file.
 * This Worker is routed on `whykusanagi.xyz/api/*` and only handles:
 *   - /api/countdown/presets    → countdown preset data
 *   - /api/countdown/generate   → countdown URL builder
 *   - /api/thumbnail            → headless PNG render of the thumbnail generator
 *   - /api/micro-gfx            → headless PNG render of the micro-gfx generator
 *   - /api/twitch-live          → whykusanagi live/offline status
 *   - /api/subathon             → subathon sub points (celeste_tts_bot + offline adjustment)
 *   - /api/celeste/models/:id   → private R2 model grants and streaming
 *   - /api/health               → health check
 * (favicon is handled by Pages `_redirects`.)
 */

import { handleCountdownPresets, handleCountdownGenerate } from './lib/countdown-api.js';
import { handleCelesteModel } from './lib/celeste-models.js';
import { handleRender } from './lib/render-api.js';
import { handleTwitchLive } from './lib/twitch-live.js';
import { handleSubathon } from './lib/subathon.js';

export default {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);

      if (url.pathname.startsWith('/api/celeste/models/')) {
        return await handleCelesteModel(request, env);
      }
      if (url.pathname === '/api/countdown/presets') {
        return handleCountdownPresets(request);
      }
      if (url.pathname === '/api/countdown/generate') {
        return handleCountdownGenerate(request);
      }
      if (url.pathname === '/api/thumbnail') {
        return handleRender(request, env, ctx, 'thumbnail');
      }
      if (url.pathname === '/api/micro-gfx') {
        return handleRender(request, env, ctx, 'micro-gfx');
      }
      if (url.pathname === '/api/twitch-live') {
        return handleTwitchLive();
      }
      if (url.pathname === '/api/subathon') {
        return handleSubathon(request, env);
      }
      if (url.pathname === '/api/health') {
        return new Response(JSON.stringify({
          status: 'ok',
          service: 'whykusanagi-worker',
          timestamp: Date.now() / 1000
        }), {
          headers: { 'Content-Type': 'application/json' }
        });
      }

      // The route is scoped to /api/*, so non-API paths never reach here (Pages
      // serves them). Return a clean 404 for anything unexpected that slips through.
      return new Response(JSON.stringify({ error: 'Not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' }
      });
    } catch (error) {
      console.error('Worker error:', error);
      return new Response(JSON.stringify({ error: 'Internal server error' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      });
    }
  },

  async scheduled(event, env, ctx) {
    console.log('Worker scheduled event triggered');
  }
};
