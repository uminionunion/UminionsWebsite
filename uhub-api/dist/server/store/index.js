// README 21.007-21.011 (V3.06): the store module. index.ts calls startStore() once and mounts storeRouter + storeWebhookHandler.
import { startCatalogSync } from './catalog.js';
import { reconcileOrders, remindLateShipping } from './orders.js';
import { cleanupActionLog } from './store-log.js';
export { storeRouter, storeWebhookHandler } from './routes.js';
let started = false;
export function startStore() {
    if (started || String(process.env.UMINION_STORE_SYNC || '').toLowerCase() === 'off')
        return;
    started = true;
    startCatalogSync();
    const hourly = setInterval(() => {
        void reconcileOrders().catch(error => console.warn('[STORE] order check failed (tried again in an hour):', error.message));
        void remindLateShipping().catch(error => console.warn('[STORE] shipping reminders failed (tried again in an hour):', error.message)); // 21.029
    }, 3600000);
    hourly.unref?.();
    const firstLook = setTimeout(() => { void reconcileOrders().catch(() => undefined); }, 150000);
    firstLook.unref?.();
    const daily = setInterval(() => { void cleanupActionLog().catch(() => undefined); }, 24 * 3600000);
    daily.unref?.();
}
//# sourceMappingURL=index.js.map