/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SHOP_NAME?: string;
  readonly VITE_SHOP_ADDRESS?: string;
  readonly VITE_WHATSAPP_PHONE?: string;
  readonly VITE_WHATSAPP_HELP_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
