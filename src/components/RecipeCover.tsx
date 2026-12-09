import React, { useEffect, useState } from 'react';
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
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [recipe.coverImage]);

  const src = recipe.coverImage?.trim();
  const isRemoteUrl = Boolean(src && /^https?:\/\//i.test(src));

  if (src && !failed) {
    return (
      <div className={`relative overflow-hidden bg-bake-oat ${className}`}>
        {/* 远程或本地图片尚未加载完成时，先用矢量封面稳态占位，避免燕麦空白 */}
        {!loaded && (
          <div className="absolute inset-0">
            <RecipeCoverSvg coverKey={recipe.coverKey} className="w-full h-full block" />
            {isRemoteUrl && (
              <span className="absolute bottom-2 right-2 px-2.5 py-1 rounded-full bg-bake-ink/70 text-white text-xs font-bold">
                封面加载中…
              </span>
            )}
          </div>
        )}
        <img
          src={src}
          alt=""
          width={720}
          height={450}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`w-full h-full aspect-[16/10] object-cover block transition-opacity duration-300 motion-reduce:transition-none ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      </div>
    );
  }

  return <RecipeCoverSvg coverKey={recipe.coverKey} className={`${className} block`} />;
};
