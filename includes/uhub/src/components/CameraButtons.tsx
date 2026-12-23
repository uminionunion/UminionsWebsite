// README 22.058 (v3.7, Salem: make it "an app app"): inside the Android/iPhone app, "Take photo" / "Record video" open the phone's own
// camera straight away (the `capture` setting of a file box), and the picture or video joins the files already chosen. On the website
// these buttons don't show: the normal "Choose files" box already offers the camera on phones there. Inline styles, so it looks the same
// in the MemeBox (its own React root), TheGardenBux and the Sales Section.
import React, { useRef } from 'react';
import { isNativeApp } from '../lib/native-app';

type Props = { onFiles: (files: File[]) => void; photo?: boolean; video?: boolean; disabled?: boolean; tone?: 'green' | 'grey' };

export default function CameraButtons({ onFiles, photo = true, video = false, disabled = false, tone = 'grey' }: Props) {
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  if (!isNativeApp()) return null;
  const style: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', gap: 6, borderRadius: 8, padding: '6px 10px', fontSize: 13, fontWeight: 600, cursor: disabled ? 'default' : 'pointer',
    border: tone === 'green' ? '1px solid #22c55e' : '1px solid #6b7280', background: tone === 'green' ? '#14532d' : '#1f2937', color: tone === 'green' ? '#fef9c3' : '#ffffff', opacity: disabled ? 0.5 : 1,
  };
  const picked = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (files.length) onFiles(files);
  };
  return (
    <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 8 }} data-camera-buttons>
      {photo && <>
        <input ref={photoInput} type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={picked} disabled={disabled} data-camera-photo-input />
        <button type="button" style={style} disabled={disabled} onClick={() => photoInput.current?.click()} data-camera-photo>📷 Take photo</button>
      </>}
      {video && <>
        <input ref={videoInput} type="file" accept="video/*" capture="environment" style={{ display: 'none' }} onChange={picked} disabled={disabled} data-camera-video-input />
        <button type="button" style={style} disabled={disabled} onClick={() => videoInput.current?.click()} data-camera-video>🎥 Record video</button>
      </>}
    </span>
  );
}
