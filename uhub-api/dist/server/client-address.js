import { createHash } from 'crypto';
const PRIVATE = [
    /^127\./, /^10\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^169\.254\./, /^0\./,
    /^::1$/, /^f[cd][0-9a-f]{2}:/i, /^fe80:/i, /^::$/,
];
const clean = (value) => value.trim().replace(/^::ffff:/i, '').replace(/^\[|\]$/g, '');
export const isPrivateAddress = (address) => PRIVATE.some(pattern => pattern.test(clean(address)));
export function clientAddress(req) {
    const header = req.headers['x-forwarded-for'];
    const chain = (Array.isArray(header) ? header.join(',') : header || '').split(',').map(clean).filter(Boolean);
    const direct = clean(req.socket?.remoteAddress || '');
    const all = [...chain, direct].filter(Boolean);
    for (let i = all.length - 1; i >= 0; i -= 1) {
        if (!isPrivateAddress(all[i]))
            return all[i].slice(0, 64);
    }
    // Only private addresses (the preview on your own computer, or a proxy that didn't pass the visitor's address on): return
    // nothing rather than a proxy's address, because banning a proxy's address would ban EVERY visitor behind it.
    return null;
}
/** 13.059: a one-way fingerprint of an address, so limits and anonymous posters never store the address itself. */
export const hashAddress = (address) => (address ? createHash('sha256').update(`uminion:${address}`).digest('hex').slice(0, 32) : null);
//# sourceMappingURL=client-address.js.map