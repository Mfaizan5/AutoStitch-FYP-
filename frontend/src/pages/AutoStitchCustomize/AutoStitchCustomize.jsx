import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CheckCircle } from 'lucide-react';
import AutoStitchPanel from '../../AutoStitchPanel';
import { fileSafeName } from '../../utils/saveImage';
import '../Customize/Customize.css';
import '../VirtualTryOn/VirtualTryOn.css'; // shared .btn-black, .upload-grid, .upload-dropzone

// Colab tunnel URL. Read from .env only (changes every session).
const API = import.meta.env.VITE_AUTOSTITCH_API || '';
const STEP_LABELS = ['Regions', 'References', 'Confirm'];

export default function AutoStitchCustomize() {
  const [status, setStatus] = useState(API ? 'checking' : 'unset');
  const [step, setStep] = useState(1);
  const location = useLocation();

  // Product page se aayi image (state mein Blob) -> Base image ke tor par File
  const initialBase = useMemo(() => {
    const blob = location.state?.baseBlob;
    if (!blob) return null;
    const ext = blob.type.split('/')[1] || 'jpg';
    return new File([blob], `${fileSafeName(location.state?.baseName)}.${ext}`, { type: blob.type });
  }, [location.state]);

  const checkServer = useCallback(async () => {
    if (!API) {
      setStatus('unset');
      return;
    }
    setStatus('checking');
    try {
      const r = await fetch(`${API.replace(/\/$/, '')}/api/health`, {
        signal: AbortSignal.timeout(8000),
      });
      setStatus(r.ok ? 'ok' : 'down');
    } catch {
      setStatus('down');
    }
  }, []);

  useEffect(() => {
    checkServer();
  }, [checkServer]);

  return (
    <div className="dashboard-page page-enter">
      <div className="container dashboard-container" style={{ justifyContent: 'center' }}>
        <main className="dashboard-main" style={{ flex: 1, width: '100%', maxWidth: '1000px', margin: '0 auto' }}>

          <div className="dashboard-section" style={{ textAlign: 'center' }}>
            <h2 className="dashboard-section-title">AI Custom Stitching</h2>
            <p className="text-muted" style={{ marginBottom: '2rem', fontSize: '0.85rem', marginLeft: 'auto', marginRight: 'auto', maxWidth: '600px' }}>
              Neckline, sleeves aur hem ko reference design se badlein. Base aur reference image upload karein, parts chunein, phir Apply.
            </p>
          </div>

          <div className="customize-stepper-v2">
            {STEP_LABELS.map((label, idx) => {
              const s = idx + 1;
              return (
                <div key={label} className={`step-v2 ${step === s ? 'active' : step > s ? 'done' : ''}`}>
                  <div className="step-v2-num">{step > s ? <CheckCircle size={14} /> : s}</div>
                  <span className="step-v2-label">{label}</span>
                  {s < STEP_LABELS.length && <div className="step-v2-line" />}
                </div>
              );
            })}
          </div>

          <div className="customize-content-wrap">
            {status === 'unset' && (
              <p style={{ color: '#b00020', textAlign: 'center' }}>
                AutoStitch server ka URL set nahi hai. <code>.env</code> mein{' '}
                <code>VITE_AUTOSTITCH_API</code> likho aur dev server restart karo.
              </p>
            )}

            {status === 'checking' && <p style={{ textAlign: 'center' }}>Server check ho raha hai…</p>}

            {status === 'down' && (
              <div style={{ color: '#b00020', textAlign: 'center' }}>
                <p>AutoStitch server se jawab nahi aaya. Colab cell chal rahi hai? Tunnel ka URL naya to nahi?</p>
                <button className="btn-black" onClick={checkServer}>DOBARA TRY KARO</button>
              </div>
            )}

            {status === 'ok' && <AutoStitchPanel apiUrl={API} onStepChange={setStep} initialBase={initialBase} />}
          </div>

        </main>
      </div>
    </div>
  );
}
