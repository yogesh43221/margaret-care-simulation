import { useState } from 'react';
import { MARGARET_PROFILE } from '../data/margaretProfile.ts';

const MARGARET_PORTRAIT_URL =
  '/src/assets/images/margaret_portrait_1798113183273.jpg';

export interface MargaretPortraitProps {
  className?: string;
  size?: 'thumb' | 'card' | 'hero';
}

export function MargaretPortrait({
  className = '',
  size = 'card',
}: MargaretPortraitProps) {
  const [imageFailed, setImageFailed] = useState(false);

  const objectPosition = 'object-cover object-[50%_20%]';

  if (imageFailed) {
    return (
      <div
        role="img"
        aria-label={`Portrait illustration placeholder for ${MARGARET_PROFILE.name}`}
        className={`flex items-center justify-center bg-[#e6ecec] text-[#0f5e63] font-display select-none ${
          size === 'thumb'
            ? 'text-sm font-semibold'
            : size === 'hero'
              ? 'text-4xl font-medium'
              : 'text-2xl font-medium'
        } ${className}`}
      >
        ME
      </div>
    );
  }

  return (
    <img
      src={MARGARET_PORTRAIT_URL}
      alt={`Fictional portrait of ${MARGARET_PROFILE.name}, an ${MARGARET_PROFILE.age}-year-old retired community librarian`}
      referrerPolicy="no-referrer"
      onError={() => setImageFailed(true)}
      className={`${objectPosition} ${className}`}
    />
  );
}
