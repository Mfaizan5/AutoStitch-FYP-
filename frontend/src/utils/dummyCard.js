// Demo card form ke helpers. Koi real payment gateway nahi hai:
// card ki details kahin bheji ya save nahi hoti, sirf format aur basic validation hoti hai.

export const formatCardNumber = (value) =>
  value.replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ');

export const formatExpiry = (value) => {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
};

// Ek field badalne par card state ka naya object (number/expiry ko format karta hai)
export const updateDummyCardField = (card, name, value) => {
  const formatted =
    name === 'number' ? formatCardNumber(value)
    : name === 'expiry' ? formatExpiry(value)
    : name === 'cvc' ? value.replace(/\D/g, '').slice(0, 4)
    : value;
  return { ...card, [name]: formatted };
};

// Valid hone par null, warna user ke liye error message
export const validateDummyCard = ({ name, number, expiry, cvc }) => {
  if (!name.trim()) return 'Cardholder name likhein.';

  if (number.replace(/\D/g, '').length !== 16) return 'Card number 16 digits ka hona chahiye.';

  const match = expiry.match(/^(\d{2})\/(\d{2})$/);
  if (!match) return 'Expiry MM/YY format mein likhein.';
  const month = Number(match[1]);
  if (month < 1 || month > 12) return 'Expiry ka month 01 se 12 ke beech hona chahiye.';

  const now = new Date();
  const expiresAt = new Date(2000 + Number(match[2]), month, 1); // us mahine ke end tak valid
  if (expiresAt <= now) return 'Card expire ho chuka hai.';

  if (!/^\d{3,4}$/.test(cvc)) return 'CVC 3 ya 4 digits ka hona chahiye.';

  return null;
};
