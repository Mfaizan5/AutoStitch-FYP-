// FASHN cloud API se virtual try-on (tryon-v1.6).
// API key sirf server par (process.env.FASHN_API_KEY) rehti hai, frontend ko kabhi nahi milti.

const FASHN_BASE_URL = 'https://api.fashn.ai/v1';
const POLL_INTERVAL_MS = 2000;
const MAX_POLLS = 60; // ~2 minute tak wait
const ALLOWED_CATEGORIES = ['auto', 'tops', 'bottoms', 'one-pieces'];

// FASHN bahar ke server se image fetch karta hai, isliye localhost/relative URLs yahan download karke
// base64 data URI bana dete hain. Data URI aur http(s) URL dono FASHN ke liye valid hain.
const toDataUri = async (src) => {
  if (!src || typeof src !== 'string') throw new Error('Image source missing hai');
  if (src.startsWith('data:image/')) return src;

  const absoluteUrl = src.startsWith('/')
    ? `http://127.0.0.1:${process.env.PORT || 5000}${src}`
    : src;
  if (!/^https?:\/\//i.test(absoluteUrl)) throw new Error('Image URL valid nahi hai');

  const imgRes = await fetch(absoluteUrl, { signal: AbortSignal.timeout(20000) });
  if (!imgRes.ok) throw new Error(`Image download nahi hui (${imgRes.status})`);

  const contentType = imgRes.headers.get('content-type') || '';
  if (!contentType.startsWith('image/')) throw new Error('Source image nahi hai');

  const base64 = Buffer.from(await imgRes.arrayBuffer()).toString('base64');
  return `data:${contentType};base64,${base64}`;
};

const errorText = (value) => {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return value.message || JSON.stringify(value);
};

// @desc    Run FASHN try-on and return the result image URL
// @route   POST /api/vto/fashn
// @access  Public (rate limited)
const runFashnTryOn = async (req, res) => {
  try {
    const apiKey = process.env.FASHN_API_KEY;
    if (!apiKey) {
      return res.status(503).json({ success: false, message: 'FASHN API key server par set nahi hai (FASHN_API_KEY).' });
    }

    const { modelImage, garmentImage, category } = req.body || {};
    if (!modelImage || !garmentImage) {
      return res.status(400).json({ success: false, message: 'Model photo aur garment image zaroori hain.' });
    }

    const authHeader = { Authorization: `Bearer ${apiKey}` };

    let modelDataUri;
    let garmentDataUri;
    try {
      [modelDataUri, garmentDataUri] = await Promise.all([toDataUri(modelImage), toDataUri(garmentImage)]);
    } catch (imgError) {
      return res.status(400).json({ success: false, message: `Image load nahi hui: ${imgError.message}` });
    }

    const runRes = await fetch(`${FASHN_BASE_URL}/run`, {
      method: 'POST',
      headers: { ...authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model_name: 'tryon-v1.6',
        inputs: {
          model_image: modelDataUri,
          garment_image: garmentDataUri,
          category: ALLOWED_CATEGORIES.includes(category) ? category : 'auto',
        },
      }),
      signal: AbortSignal.timeout(60000),
    });
    const runData = await runRes.json().catch(() => ({}));
    if (!runRes.ok || !runData.id) {
      return res.status(502).json({
        success: false,
        message: errorText(runData.error) || runData.message || `FASHN request fail hui (${runRes.status})`,
      });
    }

    for (let attempt = 0; attempt < MAX_POLLS; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));

      const statusRes = await fetch(`${FASHN_BASE_URL}/status/${runData.id}`, {
        headers: authHeader,
        signal: AbortSignal.timeout(20000),
      });
      const statusData = await statusRes.json().catch(() => ({}));

      if (statusData.status === 'completed') {
        const resultUrl = Array.isArray(statusData.output) ? statusData.output[0] : null;
        if (!resultUrl) {
          return res.status(502).json({ success: false, message: 'FASHN ne result image nahi bheji.' });
        }
        return res.json({ success: true, resultUrl });
      }

      if (statusData.status === 'failed') {
        return res.status(422).json({
          success: false,
          message: errorText(statusData.error) || 'Try-on generate nahi ho saka. Dusri photo try karein.',
        });
      }
    }

    return res.status(504).json({ success: false, message: 'Try-on mein zyada time lag gaya. Dobara koshish karein.' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

module.exports = { runFashnTryOn };
