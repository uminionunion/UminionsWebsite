// Vite turns `file.woff2?inline` into a data address (a string). README 22.084.
declare module '*.woff2?inline' {
  const src: string;
  export default src;
}
