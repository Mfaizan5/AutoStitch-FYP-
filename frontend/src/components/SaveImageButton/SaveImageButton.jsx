import { Download } from 'lucide-react';
import { saveImage } from '../../utils/saveImage';
import './SaveImageButton.css';

// Listing image ke upar "save" button. Card ke link/click ko rokta hai.
export default function SaveImageButton({ url, name, className = '' }) {
  if (!url) return null;

  const handleClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    saveImage(url, name);
  };

  return (
    <button
      type="button"
      className={`save-image-btn ${className}`}
      onClick={handleClick}
      title="Image save karein"
      aria-label="Image save karein"
    >
      <Download size={16} />
    </button>
  );
}
