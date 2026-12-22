'use client';

import React, { useState } from 'react';

interface DishPhotoGalleryProps {
  images?: string[] | null;
  title: string;
}

export function DishPhotoGallery({ images, title }: DishPhotoGalleryProps) {
  const safeImages = Array.isArray(images)
    ? images.filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
    : [];
  const [activeIndex, setActiveIndex] = useState(0);

  if (safeImages.length === 0) {
    return (
      <div className="ll-dish-media">
        <img
          src="/assets/banana-leaf-meal.webp"
          alt={title}
        />
      </div>
    );
  }

  const index = activeIndex >= safeImages.length ? 0 : activeIndex;

  return (
    <div className="ll-dish-media">
      <img src={safeImages[index]} alt={`${title} photo ${index + 1}`} />
      {safeImages.length > 1 && (
        <div className="ll-dish-media-nav" role="tablist" aria-label={`${title} photos`}>
          {safeImages.map((_, i) => (
            <button
              key={i}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={`View photo ${i + 1}`}
              className={`ll-dish-media-dot ${i === index ? 'active' : ''}`}
              onClick={() => setActiveIndex(i)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
