import sharp from 'sharp';
import { spawn } from 'child_process';
import { promises as fs } from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
sharp.cache({ files: 0 });
export class InvalidMediaError extends Error {
}
/** The first video stream's codec name (e.g. h264, hevc), or '' when ffprobe can't tell. */
function videoCodec(source) {
    return new Promise(resolve => {
        const probe = process.env.FFPROBE_PATH || (process.env.FFMPEG_PATH ? process.env.FFMPEG_PATH.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1') : 'ffprobe');
        const child = spawn(probe, ['-v', 'error', '-protocol_whitelist', 'file', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', source], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
        let out = '';
        child.stdout.on('data', chunk => { out += chunk.toString(); });
        child.once('error', () => resolve(''));
        child.once('close', () => resolve(out.trim().split(/\s+/)[0] || ''));
    });
}
export async function sanitizeUploadedMedia(source, extension, imageBytes) {
    // README 13.045: a .mov (QuickTime, same family as MP4) is rewrapped into an .mp4 file, so every browser can play it.
    const isVideo = extension === '.mp4' || extension === '.mov';
    const output = path.join(path.dirname(source), `${randomUUID()}${isVideo ? '.mp4' : extension}`);
    try {
        if (isVideo) {
            const input = await fs.open(source, 'r');
            try {
                const header = Buffer.alloc(12);
                await input.read(header, 0, header.length, 0);
                const box = header.toString('ascii', 4, 8);
                // Older QuickTime .mov files may start with another box; ffmpeg below still checks the whole file.
                if (box !== 'ftyp' && !(extension === '.mov' && ['wide', 'moov', 'mdat', 'free', 'skip'].includes(box)))
                    throw new InvalidMediaError('The file is not an MP4/MOV container');
            }
            finally {
                await input.close();
            }
            const codec = await videoCodec(source);
            await new Promise((resolve, reject) => {
                const child = spawn(process.env.FFMPEG_PATH || 'ffmpeg', [
                    '-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist', 'file',
                    '-i', source, '-map', '0:v:0', '-map', '0:a?', '-c', 'copy',
                    // HEVC (most iPhone videos) needs the hvc1 tag or Safari won't play it; other codecs keep their own. -f mp4: always an MP4 file.
                    '-map_metadata', '-1', '-map_chapters', '-1', '-movflags', '+faststart', ...(codec === 'hevc' ? ['-tag:v', 'hvc1'] : []), '-f', 'mp4', '-y', output,
                ], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
                let details = '';
                child.stderr.on('data', chunk => { details = (details + chunk.toString()).slice(-4000); });
                child.once('error', reject);
                child.once('close', code => code === 0 ? resolve() : reject(new InvalidMediaError(`Invalid MP4 media: ${details}`)));
            });
        }
        else {
            const format = extension === '.jpg' || extension === '.jpeg' ? 'jpeg' : extension.slice(1);
            const image = sharp(imageBytes || source, { animated: extension === '.gif', failOn: 'warning' });
            try {
                const metadata = await image.metadata();
                if (metadata.format !== format || !metadata.width || !metadata.height) {
                    throw new InvalidMediaError('The file contents do not match the selected image type');
                }
                // Honor EXIF display orientation, then strip metadata without resizing or changing proportions.
                image.autoOrient();
                if (format === 'jpeg')
                    await image.jpeg({ quality: 100, chromaSubsampling: '4:4:4' }).toFile(output);
                else if (format === 'png')
                    await image.png().toFile(output);
                else if (format === 'gif')
                    await image.gif().toFile(output);
                else if (format === 'webp')
                    await image.webp({ quality: 95 }).toFile(output); // 13.059 (safe-picture.ts)
                else
                    throw new InvalidMediaError('Unsupported media format');
            }
            finally {
                image.destroy();
            }
        }
        if (!(await fs.stat(output)).size)
            throw new InvalidMediaError('The media is empty');
        return output;
    }
    catch (error) {
        await fs.rm(output, { force: true });
        if (error instanceof InvalidMediaError)
            throw error;
        if (error instanceof Error && 'code' in error && ['ENOENT', 'ENOSPC', 'EACCES'].includes(String(error.code)))
            throw error;
        throw new InvalidMediaError(error instanceof Error ? error.message : 'Invalid media file');
    }
}
//# sourceMappingURL=media-sanitizer.js.map