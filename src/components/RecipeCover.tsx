import React, { useEffect, useRef, useState } from 'react';
import type { Recipe } from '../types/baking';
import { RecipeCoverSvg } from './RecipeIllustration';

interface RecipeCoverProps {
  recipe: Recipe;
  className?: string;
  /** 首屏核心封面可传 true 跳过懒加载 */
  eager?: boolean;
}

export const RecipeCover: React.FC<RecipeCoverProps> = ({
  recipe,
  className = 'w-full h-36',
  eager = false
}) => {
  const src = recipe.coverImage?.trim() || '';
  const isRemoteUrl = Boolean(src && /^https?:\/\//i.test(src));

  const imgRef = useRef<HTMLImageElement | null>(null);
  const prevSrcRef = useRef<string>(src);
  const [failed, setFailed] = useState(false);
  // 本地离线 .webp 与 data: Base64 成品图直接全不透明展示，绝不先盖抽象 SVG
  const [loaded, setLoaded] = useState(!isRemoteUrl);

  useEffect(() => {
    if (prevSrcRef.current !== src) {
      prevSrcRef.current = src;
      setFailed(false);
      setLoaded(!isRemoteUrl);
    }
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
    }
  }, [src, isRemoteUrl]);

  if (src && !failed) {
    return (
      <div className={`relative overflow-hidden bg-bake-oat ${className}`}>
        <img
          ref={imgRef}
          src={src}
          alt=""
          width={720}
          height={450}
          loading={eager || !isRemoteUrl ? 'eager' : 'lazy'}
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`w-full h-full object-cover block ${
            isRemoteUrl
              ? `transition-opacity duration-300 motion-reduce:transition-none ${
                  loaded ? 'opacity-100' : 'opacity-0'
                }`
              : ''
          }`}
        />
        {isRemoteUrl && !loaded && (
          <div className="absolute inset-0 flex items-center justify-center bg-bake-oat">
            <span className="px-2.5 py-1 rounded-full bg-bake-ink/70 text-white text-xs font-bold">
              封面加载中…
            </span>
          </div>
        )}
      </div>
    );
  }

  return <RecipeCoverSvg coverKey={recipe.coverKey} className={`${className} block`} />;
};
