/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_BAKELITE_ZHIPU_KEY?: string;
  readonly VITE_BAKELITE_IMAGE_BASE_URL?: string;
  readonly VITE_BAKELITE_IMAGE_KEY?: string;
  readonly VITE_BAKELITE_IMAGE_MODEL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
