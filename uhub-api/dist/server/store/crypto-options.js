// README 22.047 + 23.4 (Salem, 2026-12-19): the crypto ways a seller can withdraw, starting with Tether (USDT).
//   "Lets also offer crypto options with instructions in readme how to set it up whenever we wanna introduce a new crypto option.
//    Along with instructions of how to connect it to the crypto: Tether"
//
// Crypto withdrawals are OFF until user id 1 turns on "Crypto withdrawals" in Admin Hub → Site settings (withdrawCryptoOpen). The site holds
// NO wallet and NO private key or seed phrase, anywhere: The unionHouse sends the coins from the Union's own wallet and records the
// transaction id with "Mark sent" (README 23.4). A wrong address or wrong network loses the coins for good, so every address is checked
// here (format AND checksum) and the seller types it twice.
//
// To add a new coin or network (README 23.4 "Adding a new crypto"): add one entry below with its address check, then the tests.
//   address 'evm'  = Ethereum-style 0x + 40 hex (EIP-55 checksum checked when the letters are mixed case): Ethereum, Polygon, BNB Chain, Arbitrum …
//   address 'tron' = Tron base58check, starts with T, 34 characters (checksum checked)
//   txid    'evm'  = 0x + 64 hex;  'tron' = 64 hex
import { createHash } from 'node:crypto';
export const CRYPTO_ASSETS = [
    {
        code: 'USDT', name: 'Tether (USDT)', networks: [
            { id: 'tron', name: 'Tron (TRC-20)', address: 'tron', example: 'T… (34 characters)' },
            { id: 'ethereum', name: 'Ethereum (ERC-20)', address: 'evm', example: '0x… (42 characters)' },
        ],
    },
];
export function findNetwork(assetCode, networkId) {
    const asset = CRYPTO_ASSETS.find(a => a.code === String(assetCode || '').trim().toUpperCase());
    const network = asset?.networks.find(n => n.id === String(networkId || '').trim().toLowerCase());
    return asset && network ? { asset, network } : null;
}
/** The tidy address (EVM in its checksum form), or null when it is not a valid address for that network. */
export function cleanCryptoAddress(kind, raw) {
    const text = String(raw ?? '').trim();
    if (kind === 'evm') {
        if (!/^0x[0-9a-fA-F]{40}$/.test(text))
            return null;
        const hex = text.slice(2);
        if (/^0+$/.test(hex))
            return null; // the zero address burns the coins
        const checksummed = toChecksumAddress(hex);
        const oneCase = hex === hex.toLowerCase() || hex === hex.toUpperCase();
        if (!oneCase && checksummed !== text)
            return null; // mixed case = a checksum, and it doesn't match: a typo
        return checksummed;
    }
    if (kind === 'tron') {
        if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(text))
            return null;
        const bytes = base58Decode(text);
        if (!bytes || bytes.length !== 25 || bytes[0] !== 0x41)
            return null;
        const check = createHash('sha256').update(createHash('sha256').update(bytes.subarray(0, 21)).digest()).digest();
        return check.subarray(0, 4).equals(bytes.subarray(21)) ? text : null;
    }
    return null;
}
/** A transaction id in the network's own form (what "Mark sent" needs for a crypto withdrawal). */
export function cleanTxid(kind, raw) {
    const text = String(raw ?? '').trim();
    if (kind === 'evm')
        return /^0x[0-9a-fA-F]{64}$/.test(text) ? text.toLowerCase() : null;
    if (kind === 'tron')
        return /^[0-9a-fA-F]{64}$/.test(text) ? text.toLowerCase() : null;
    return null;
}
const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function base58Decode(text) {
    let value = 0n;
    for (const char of text) {
        const digit = BASE58.indexOf(char);
        if (digit < 0)
            return null;
        value = value * 58n + BigInt(digit);
    }
    const bytes = [];
    while (value > 0n) {
        bytes.unshift(Number(value & 0xffn));
        value >>= 8n;
    }
    for (const char of text) {
        if (char !== '1')
            break;
        bytes.unshift(0);
    }
    return Buffer.from(bytes);
}
function toChecksumAddress(hex) {
    const lower = hex.toLowerCase();
    const hash = keccak256(Buffer.from(lower, 'ascii')).toString('hex');
    let out = '0x';
    for (let i = 0; i < 40; i++)
        out += parseInt(hash[i], 16) >= 8 ? lower[i].toUpperCase() : lower[i];
    return out;
}
// Keccak-256 (the original Keccak padding Ethereum uses, not NIST SHA3-256, which Node has). Small and only used for address checksums.
const MASK = (1n << 64n) - 1n;
const ROUND_CONSTANTS = [
    0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n, 0x000000000000808bn, 0x0000000080000001n,
    0x8000000080008081n, 0x8000000000008009n, 0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
    0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n, 0x8000000000008002n, 0x8000000000000080n,
    0x000000000000800an, 0x800000008000000an, 0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];
const ROTATIONS = [[0, 36, 3, 41, 18], [1, 44, 10, 45, 2], [62, 6, 43, 15, 61], [28, 55, 25, 21, 56], [27, 20, 39, 8, 14]]; // [x][y]
const rotl = (value, by) => (by === 0 ? value : ((value << BigInt(by)) | (value >> BigInt(64 - by))) & MASK);
function keccakF(state) {
    for (let round = 0; round < 24; round++) {
        const c = [0, 1, 2, 3, 4].map(x => state[x] ^ state[x + 5] ^ state[x + 10] ^ state[x + 15] ^ state[x + 20]);
        for (let x = 0; x < 5; x++) {
            const d = c[(x + 4) % 5] ^ rotl(c[(x + 1) % 5], 1);
            for (let y = 0; y < 5; y++)
                state[x + 5 * y] ^= d;
        }
        const b = new Array(25).fill(0n);
        for (let x = 0; x < 5; x++)
            for (let y = 0; y < 5; y++)
                b[y + 5 * ((2 * x + 3 * y) % 5)] = rotl(state[x + 5 * y], ROTATIONS[x][y]);
        for (let x = 0; x < 5; x++)
            for (let y = 0; y < 5; y++) {
                state[x + 5 * y] = b[x + 5 * y] ^ (~b[(x + 1) % 5 + 5 * y] & MASK & b[(x + 2) % 5 + 5 * y]);
            }
        state[0] ^= ROUND_CONSTANTS[round];
    }
}
export function keccak256(data) {
    const rate = 136;
    const padded = Buffer.alloc(Math.ceil((data.length + 1) / rate) * rate);
    data.copy(padded);
    padded[data.length] ^= 0x01;
    padded[padded.length - 1] ^= 0x80;
    const state = new Array(25).fill(0n);
    for (let offset = 0; offset < padded.length; offset += rate) {
        for (let lane = 0; lane < rate / 8; lane++)
            state[lane] ^= padded.readBigUInt64LE(offset + lane * 8);
        keccakF(state);
    }
    const out = Buffer.alloc(32);
    for (let lane = 0; lane < 4; lane++)
        out.writeBigUInt64LE(state[lane], lane * 8);
    return out;
}
//# sourceMappingURL=crypto-options.js.map