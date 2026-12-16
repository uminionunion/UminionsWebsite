import path from 'path';
import fs from 'fs';
import express from 'express';
import { installPictureAssets } from './picture-assets.js';
/**
 * Sets up static file serving for the Express app in production.
 * Serves uploads, and dist/public only when it exists (21.002).
 */
export function setupStaticServing(app) {
    // 21.002 (V3.06): only dist/public, and only when it holds an index.html. The old candidates (dist, public, the project
    // folder) could expose the server's compiled code or the data folder.
    const candidate = path.join(process.cwd(), 'dist', 'public');
    let publicDir = null;
    try {
        if (fs.statSync(path.join(candidate, 'index.html')).isFile())
            publicDir = candidate;
    }
    catch {
        publicDir = null;
    }
    if (publicDir)
        app.use(express.static(publicDir));
    // Serve uploads directory
    // Quests 8 + 45: small WebP copies of uploaded pictures (falls back to the original until a copy exists).
    installPictureAssets(app);
    app.use('/api/uploads/user-photos', express.static(path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), 'uploads', 'user-photos'), {
        etag: false,
        lastModified: false,
        setHeaders: response => { response.setHeader('Cache-Control', 'no-store'); response.setHeader('X-Content-Type-Options', 'nosniff'); },
    }));
    // Uploaded files get unique names and never change, so browsers may keep them for 7 days (lag fix, 2026-12-12).
    app.use('/api/uploads', express.static(path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), 'uploads'), { maxAge: '7d' }));
    // SPA fallback: only when a built web folder exists (21.002).
    if (!publicDir)
        return;
    const dir = publicDir;
    app.get('/{*splat}', (req, res, next) => {
        if (req.method !== 'GET' || req.path.startsWith('/api/'))
            return next();
        res.sendFile(path.join(dir, 'index.html'), (err) => {
            if (err)
                next(err);
        });
    });
}
//# sourceMappingURL=static-serve.js.map