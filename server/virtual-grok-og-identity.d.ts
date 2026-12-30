declare module "virtual:grok-og-identity" {
  export const grokOgIdentity: {
    site: {
      title?: string;
      description?: string;
      type?: string;
      card?: string;
      image?: string;
      banner?: string;
      color?: string;
    };
    pwa?: {
      icons?: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
      theme?: string;
      description?: string;
      lang?: string;
    };
  };
}
