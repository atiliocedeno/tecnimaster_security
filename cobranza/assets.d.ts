declare module '*.png?inline' { const src:string; export default src; }
declare module '*.webp' { const src:string; export default src; }

interface ImportMeta { readonly env: {readonly VITE_TEC_QA?:string}; }
