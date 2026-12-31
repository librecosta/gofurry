declare module '*.wasm' {
  const module: WebAssembly.Module
  export default module
}

// The decoder supports a precompiled Workers module in its two-argument init.
declare module '@jsquash/webp/decode.js' {
  export function init(module: WebAssembly.Module, options: object): Promise<void>
  export default function decode(input: ArrayBuffer): Promise<{ width: number; height: number; data: Uint8ClampedArray }>
}
