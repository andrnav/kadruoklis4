/// <reference types="vite/client" />

declare module "*.mjs?raw" {
  const content: string;
  export default content;
}
