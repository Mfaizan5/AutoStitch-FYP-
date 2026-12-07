// AutoStitchPanel.jsx — Neckline / Sleeves / Hem customization panel (React, koi extra library nahi)
//
// Use:  <AutoStitchPanel apiUrl={import.meta.env.VITE_AUTOSTITCH_API} apiKey={import.meta.env.VITE_AUTOSTITCH_KEY} />
//   Vite:  .env mein   VITE_AUTOSTITCH_API=https://xxxx.trycloudflare.com     (Colab cell jo URL print kare)
//   CRA :  .env mein   REACT_APP_AUTOSTITCH_API=...   aur  process.env.REACT_APP_AUTOSTITCH_API use karo
//   Tunnel ka URL har baar badalta hai: .env badlo aur dev server restart karo.
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { downloadBlob } from "./utils/saveImage";
import { getAutoStitchSession, setAutoStitchSession } from "./utils/autoStitchSession";

const PARTS = [
  { id: "neckline", label: "Neckline (gala)" },
  { id: "sleeves", label: "Sleeves (aastin)" },
  { id: "hem", label: "Hem (daman)" },
];

export default function AutoStitchPanel({ apiUrl, apiKey = "", onStepChange, initialBase = null }) {
  // Product page se naya base aaye to purani state nahi, warna pichli state wapas (Back ke baad)
  const saved = initialBase ? null : getAutoStitchSession();
  const [base, setBase] = useState(saved?.base ?? null);
  const [ref, setRef] = useState(saved?.ref ?? null);
  const [partRefs, setPartRefs] = useState(saved?.partRefs ?? { neckline: null, sleeves: null, hem: null }); // har part ka alag reference (optional)
  const [parts, setParts] = useState(saved?.parts ?? { neckline: true, sleeves: true, hem: false });
  const [hemMode, setHemMode] = useState(saved?.hemMode ?? "Naya (seedhi patti)");
  const [job, setJob] = useState(saved?.job ?? null);        // server ka job object
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(saved?.error ?? "");
  const [submittedParts, setSubmittedParts] = useState(saved?.submittedParts ?? []); // jo parts Apply par bheje gaye
  const [bidBusy, setBidBusy] = useState(false);
  const [bidMsg, setBidMsg] = useState(null); // { type: "error", text }
  const navigate = useNavigate();
  const timer = useRef(null);
  const jobIdRef = useRef(saved?.jobId ?? null);

  // Pichla job abhi chal raha ho to polling dobara shuru
  useEffect(() => {
    const s = saved?.job?.status;
    if (saved?.jobId && s && s !== "done" && s !== "failed") {
      setBusy(true);
      poll(saved.jobId);
    }
    // sirf mount par
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // State ko memory mein save rakhta hai (Back karne par wapas aane ke liye)
  useEffect(() => {
    setAutoStitchSession({
      base, ref, partRefs, parts, hemMode, job, submittedParts, error, jobId: jobIdRef.current,
    });
  }, [base, ref, partRefs, parts, hemMode, job, submittedParts, error]);

  const headers = apiKey ? { "X-API-Key": apiKey } : {};
  // <img> tag header bhej nahi sakta: key ho to image ko fetch karke blob URL banate hain
  const [blobs, setBlobs] = useState({});
  const full = (path) => apiUrl.replace(/\/$/, "") + path;

  useEffect(() => () => clearTimeout(timer.current), []);

  // Product page se aayi image Base mein pehle se bhari rahe (user badal sakta hai)
  useEffect(() => {
    if (initialBase) setBase(initialBase);
  }, [initialBase]);

  // Stepper ke liye: 1 = images chuno, 2 = images tayyar, 3 = result aa gaya
  useEffect(() => {
    if (!onStepChange) return;
    const refsReady = ref || PARTS.filter((p) => parts[p.id]).every((p) => partRefs[p.id]);
    onStepChange(job?.status === "done" ? 3 : base && refsReady ? 2 : 1);
  }, [base, ref, partRefs, parts, job, onStepChange]);

  async function loadBlob(path) {
    if (!apiKey) return full(path);
    if (blobs[path]) return blobs[path];
    const r = await fetch(full(path), { headers });
    const u = URL.createObjectURL(await r.blob());
    setBlobs((b) => ({ ...b, [path]: u }));
    return u;
  }

  async function poll(id) {
    try {
      const r = await fetch(full(`/api/jobs/${id}`), { headers });
      if (!r.ok) throw new Error(`Server ne ${r.status} diya`);
      const j = await r.json();
      setJob(j);
      if (j.status === "done" || j.status === "failed") {
        setBusy(false);
        if (apiKey) { // blob URLs pehle se tayyar kar do
          if (j.result_url) loadBlob(j.result_url);
          (j.steps || []).forEach((s) => loadBlob(s.url));
        }
        return;
      }
      timer.current = setTimeout(() => poll(id), 2000);
    } catch (e) {
      setBusy(false);
      setError("Server se rabta toot gaya. Colab cell chal rahi hai? URL naya to nahi? (" + e.message + ")");
    }
  }

  async function submit() {
    setError(""); setJob(null);
    const chosen = PARTS.filter((p) => parts[p.id]).map((p) => p.id);
    if (!base) return setError("Pehle base image chuno");
    if (!chosen.length) return setError("Kam az kam ek part tick karo");
    // Main reference tab chahiye jab koi tick part ka apna reference na ho
    const needMain = chosen.some((id) => !partRefs[id]);
    if (needMain && !ref) return setError("Reference image chuno (ya har tick part ka alag reference)");
    const MAX_BYTES = 12 * 1024 * 1024;
    const files = [base, ref, ...chosen.map((id) => partRefs[id])].filter(Boolean);
    if (files.some((f) => f.size > MAX_BYTES)) return setError("Har image 12 MB se chhoti honi chahiye");
    const fd = new FormData();
    fd.append("base", base);
    if (ref) fd.append("reference", ref);
    chosen.forEach((id) => { // sirf wahi part ke refs jo tick hain; khali ho to main reference use hota hai
      if (partRefs[id]) fd.append(`${id}_ref`, partRefs[id]);
    });
    fd.append("parts", chosen.join(","));
    fd.append("hem_mode", hemMode);
    setSubmittedParts(chosen);
    setBidMsg(null);
    setBusy(true);
    try {
      const r = await fetch(full("/api/customize"), { method: "POST", body: fd, headers });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.detail || `Server ne ${r.status} diya`);
      jobIdRef.current = j.job_id;
      setJob({ id: j.job_id, status: "queued" });
      poll(j.job_id);
    } catch (e) {
      setBusy(false);
      const unreachable = e instanceof TypeError; // fetch network failure
      setError(unreachable
        ? "Server se rabta nahi ho saka. Colab cell chal rahi hai? URL naya to nahi?"
        : e.message);
    }
  }

  // Result image server se laa kar Blob banata hai (save aur bidding dono ke liye)
  async function fetchResultBlob() {
    const r = await fetch(full(job.result_url), { headers, signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(`Result image nahi mili (${r.status})`);
    return r.blob();
  }

  async function saveResult() {
    setBidMsg(null);
    try {
      const blob = await fetchResultBlob();
      const u = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = u;
      a.download = `autostitch-result-${Date.now()}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(u), 1000);
    } catch (e) {
      setBidMsg({ type: "error", text: "Save nahi ho saka: " + e.message });
    }
  }

  // Result pehle device par save, phir bid request page (/customize) khulta hai jahan
  // result image reference ke tor par aur parts pehle se chune hue hote hain
  async function continueForBidding() {
    setBidMsg(null);
    if (!localStorage.getItem("user")) {
      return setBidMsg({ type: "error", text: "Bidding ke liye pehle login karein." });
    }
    setBidBusy(true);
    try {
      const blob = await fetchResultBlob();
      downloadBlob(blob, job.result_url, "autostitch-result");
      navigate("/customize", {
        state: {
          resultBlob: blob,
          baseBlob: base,
          baseName: "autostitch-base",
          regions: submittedParts.map((id) => (id === "hem" ? "hemline" : id)),
        },
      });
    } catch (e) {
      setBidMsg({ type: "error", text: "Result save nahi ho saka: " + e.message });
    } finally {
      setBidBusy(false);
    }
  }

  const src = (path) => (apiKey ? blobs[path] || "" : full(path));
  const statusText = { queued: "Line mein hai…", running: "Ban raha hai (10–60 second lagte hain)…" };

  return (
    <div className="customize-panel">
      <div className="upload-grid">
        <Picker label="Base (jis par lagana hai)" file={base} onChange={setBase} />
        <Picker label="Main reference (jis se lena hai)" file={ref} onChange={setRef} />
      </div>

      <div className="upload-section" style={{ marginTop: "1.5rem" }}>
        <h3 className="upload-section-title">Select Parts</h3>
        <div className="regions-selection-grid">
          {PARTS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`region-pill ${parts[p.id] ? "active" : ""}`}
              onClick={() => setParts({ ...parts, [p.id]: !parts[p.id] })}
            >
              <span className="region-pill-name">{p.label}</span>
            </button>
          ))}
        </div>
      </div>

      {PARTS.some((p) => parts[p.id]) && (
        <div className="upload-section" style={{ marginTop: "1.5rem" }}>
          <h3 className="upload-section-title">Har part ke liye alag reference (optional)</h3>
          <p className="upload-hint" style={{ marginBottom: 12 }}>
            Kisi part ka reference na chuno to upar wala main reference use hoga.
          </p>
          <div className="upload-grid">
            {PARTS.filter((p) => parts[p.id]).map((p) => (
              <Picker
                key={p.id}
                compact
                label={`${p.label} ka reference`}
                file={partRefs[p.id]}
                onChange={(f) => setPartRefs((prev) => ({ ...prev, [p.id]: f }))}
              />
            ))}
          </div>
        </div>
      )}

      {parts.hem && (
        <div className="custom-form-group" style={{ marginTop: "1rem" }}>
          <label>Hem ka tareeqa</label>
          <select value={hemMode} onChange={(e) => setHemMode(e.target.value)}>
            <option>Naya (seedhi patti)</option>
            <option>Purana (v1)</option>
          </select>
        </div>
      )}

      <div className="upload-action" style={{ marginTop: "2rem" }}>
        <button onClick={submit} disabled={busy} className="btn-black">
          {busy ? "RUKO…" : "APPLY"}
        </button>
      </div>

      {error && <p style={{ color: "#b00020" }}>{error}</p>}
      {job && statusText[job.status] && <p>{statusText[job.status]}</p>}

      {job?.status === "failed" && <p style={{ color: "#b00020" }}>{job.error || "Kaam nahi hua"}</p>}

      {job?.status === "done" && (
        <div>
          <h3>Result</h3>
          <ResultImage src={src(job.result_url)} alt="Result" style={{ maxWidth: "100%", borderRadius: 8 }} />
          <h4>Har step ke baad</h4>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {(job.steps || []).map((s) => (
              <figure key={s.i} style={{ margin: 0, width: 200 }}>
                <ResultImage src={src(s.url)} alt={s.label} style={{ width: "100%", borderRadius: 6 }} />
                <figcaption style={{ fontSize: 12 }}>{s.label}</figcaption>
              </figure>
            ))}
          </div>
          <div style={{ marginTop: 24, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
            <button type="button" className="btn-black" onClick={saveResult}>SAVE</button>
            <button type="button" className="btn-black" onClick={continueForBidding} disabled={bidBusy}>
              {bidBusy ? "BHEJ RAHE HAIN…" : "CONTINUE FOR BIDDING"}
            </button>
          </div>
          {bidMsg && (
            <p style={{ marginTop: 12, color: bidMsg.type === "error" ? "#b00020" : "#1a7f37" }}>
              {bidMsg.text}
            </p>
          )}
          {(job.log || []).some((l) => l.startsWith("SKIP")) && (
            <details style={{ marginTop: 12 }} open>
              <summary>Kuch parts nahi lage</summary>
              <ul>{job.log.filter((l) => l.startsWith("SKIP")).map((l, i) => <li key={i}>{l}</li>)}</ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

// Result/step image: load fail ho to khali jagah ki bajaye saaf message + retry
function ResultImage({ src, alt, style }) {
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  if (failed) {
    return (
      <div style={{ color: "#b00020", padding: 12, fontSize: 13 }}>
        {alt} load nahi hui. Tunnel dheema ho sakta hai.{" "}
        <button type="button" onClick={() => { setFailed(false); setRetry((n) => n + 1); }}>Dobara</button>
      </div>
    );
  }
  const finalSrc = retry && src ? `${src}${src.includes("?") ? "&" : "?"}retry=${retry}` : src;
  return <img src={finalSrc} alt={alt} style={style} onError={() => setFailed(true)} />;
}

function Picker({ label, file, onChange, compact = false }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!file) return setUrl("");
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  if (compact) {
    return (
      <div>
        <div className="upload-section-title" style={{ fontSize: 14 }}>{label}</div>
        {url && <img src={url} alt="" style={{ display: "block", width: "100%", maxHeight: 160, objectFit: "contain", borderRadius: 6, marginBottom: 6 }} />}
        <input type="file" accept="image/*" onChange={(e) => onChange(e.target.files?.[0] || null)} />
      </div>
    );
  }
  return (
    <div className="upload-section">
      <h3 className="upload-section-title">{label}</h3>
      <div className="upload-dropzone filled">
        {url ? (
          <img src={url} alt="" className="upload-preview" />
        ) : (
          <div className="upload-placeholder">
            <p className="upload-hint">Image chuno (JPG/PNG, 12 MB se kam)</p>
          </div>
        )}
      </div>
      <input type="file" accept="image/*" style={{ marginTop: 8 }} onChange={(e) => onChange(e.target.files?.[0] || null)} />
    </div>
  );
}
