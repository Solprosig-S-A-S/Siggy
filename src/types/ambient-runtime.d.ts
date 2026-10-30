// ========================================================================================
// AMBIENT TYPE DECLARATIONS FOR ZERO-ERROR IDE / TSSERVER RESOLUTION
// ========================================================================================
// Archivo ambient script (sin import/export en la raíz) para que TypeScript resuelva
// globalmente JSX, React, ReactDOM, Supabase, Zod, pdf-lib y Deno Edge Functions.
// ========================================================================================

declare namespace React {
  export type ReactNode = any;
  export type ReactElement = any;
  export type FC<P = {}> = (props: P & { children?: any; key?: any }) => any;
  export type FunctionComponent<P = {}> = FC<P>;
  export type FormEvent<T = Element> = any;
  export type ChangeEvent<T = Element> = any;
  export type MouseEvent<T = Element> = any;
  export type PointerEvent<T = Element> = { preventDefault(): void; stopPropagation(): void; currentTarget: T; target: EventTarget; button: number; clientX: number; clientY: number; pointerId: number; type: string };
  export type KeyboardEvent<T = Element> = { preventDefault(): void; currentTarget: T; target: EventTarget; key: string; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean };
  export type CSSProperties = Record<string, string | number | undefined>;
  export function useState<T>(initialState: T | (() => T)): [T, (newState: T | ((prev: T) => T)) => void];
  export function useEffect(effect: () => void | (() => void), deps?: readonly any[]): void;
  export const useLayoutEffect: typeof useEffect;
  export function useMemo<T>(factory: () => T, deps: readonly any[]): T;
  export function useCallback<T extends (...args: any[]) => any>(callback: T, deps: readonly any[]): T;
  export function useId(): string;
  export function useRef<T>(initialValue: T): { current: T };
  export const StrictMode: FC<{ children?: any }>;
  export const Fragment: any;
  export function createElement(type: any, props?: any, ...children: any[]): any;
}

declare const React: typeof React;

declare namespace JSX {
  type ElementType = any;
  interface Element {
    [key: string]: any;
  }
  interface ElementClass {
    render(): any;
  }
  interface ElementAttributesProperty {
    props: {};
  }
  interface ElementChildrenAttribute {
    children: any;
  }
  interface IntrinsicAttributes {
    key?: any;
    children?: any;
  }
  interface IntrinsicClassAttributes<T> {
    ref?: any;
    key?: any;
  }
  interface IntrinsicElements {
    [elemName: string]: any;
  }
}

declare const Deno: {
  env: {
    get(key: string): string | undefined;
    set(key: string, value: string): void;
    toObject(): Record<string, string>;
  };
  serve(
    handler: (req: Request) => Response | Promise<Response>,
  ): void;
  [key: string]: any;
};

declare namespace Deno {
  export interface Env {
    get(key: string): string | undefined;
    set(key: string, value: string): void;
    toObject(): Record<string, string>;
  }
  export const env: Env;
  export function serve(
    handler: (req: Request) => Response | Promise<Response>,
  ): void;
}

declare module "https://deno.land/*" {
  export const serve: any;
  export const z: any;
  const anyDefault: any;
  export default anyDefault;
}

declare module "https://esm.sh/*" {
  export const createClient: any;
  export type SupabaseClient = any;
  export const PDFDocument: any;
  export const StandardFonts: any;
  export const rgb: any;
  const anyDefault: any;
  export default anyDefault;
}

declare module "https://deno.land/std@0.224.0/http/server.ts" {
  export function serve(
    handler: (req: Request) => Response | Promise<Response>,
  ): void;
}

declare module "https://esm.sh/@supabase/supabase-js@2.45.4" {
  export function createClient(url: string, key: string, options?: any): any;
  export type SupabaseClient = any;
}

declare module "https://deno.land/x/zod@v3.23.8/mod.ts" {
  export const z: any;
  export namespace z {
    export type infer<T> = any;
  }
}

declare module "https://esm.sh/pdf-lib@1.17.1" {
  export const PDFDocument: {
    create(): Promise<{
      addPage(size?: [number, number]): {
        drawRectangle(options: Record<string, any>): void;
        drawText(text: string, options?: Record<string, any>): void;
        drawLine(options: Record<string, any>): void;
      };
      embedFont(fontName: string): Promise<any>;
      embedJpg(data: string | Uint8Array): Promise<any>;
      getPages(): any[];
      save(): Promise<Uint8Array>;
    }>;
  };
  export const StandardFonts: {
    Helvetica: string;
    HelveticaBold: string;
    Courier: string;
  };
  export function rgb(r: number, g: number, b: number): any;
}

declare module "react" {
  export as namespace React;
  export type ReactNode = any;
  export type ReactElement = any;
  export type FC<P = {}> = (props: P & { children?: any; key?: any }) => any;
  export type FunctionComponent<P = {}> = FC<P>;

  export type FormEvent<T = Element> = {
    preventDefault(): void;
    stopPropagation(): void;
    currentTarget: T;
    target: any;
  };

  export type ChangeEvent<T = Element> = {
    preventDefault(): void;
    stopPropagation(): void;
    target: T & { value: string; checked?: boolean; files?: FileList | null };
    currentTarget: T & {
      value: string;
      checked?: boolean;
      files?: FileList | null;
    };
  };

  export type MouseEvent<T = Element> = {
    preventDefault(): void;
    stopPropagation(): void;
    currentTarget: T;
    target: any;
  };
  export type PointerEvent<T = Element> = FormEvent<T> & { button: number; clientX: number; clientY: number; pointerId: number; type: string };
  export type KeyboardEvent<T = Element> = FormEvent<T> & { key: string; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean };

  export type CSSProperties = Record<string, string | number | undefined>;

  export function useState<T>(
    initialState: T | (() => T),
  ): [T, (newState: T | ((prev: T) => T)) => void];
  export function useEffect(
    effect: () => void | (() => void),
    deps?: readonly any[],
  ): void;
  export const useLayoutEffect: typeof useEffect;
  export function useMemo<T>(factory: () => T, deps: readonly any[]): T;
  export function useCallback<T extends (...args: any[]) => any>(
    callback: T,
    deps: readonly any[],
  ): T;
  export function useId(): string;
  export function useRef<T>(initialValue: T): { current: T };
  export const StrictMode: FC<{ children?: any }>;
  export const Fragment: any;
  export function createElement(
    type: any,
    props?: any,
    ...children: any[]
  ): any;

  export namespace JSX {
    export type ElementType = any;
    export interface Element {
      [key: string]: any;
    }
    export interface ElementClass {
      render(): any;
    }
    export interface ElementAttributesProperty {
      props: {};
    }
    export interface ElementChildrenAttribute {
      children: any;
    }
    export interface IntrinsicAttributes {
      key?: any;
      children?: any;
    }
    export interface IntrinsicClassAttributes<T> {
      ref?: any;
      key?: any;
    }
    export interface IntrinsicElements {
      [elemName: string]: any;
    }
  }

  const ReactDefault: {
    useState: typeof useState;
    useEffect: typeof useEffect;
    useLayoutEffect: typeof useLayoutEffect;
    useMemo: typeof useMemo;
    useCallback: typeof useCallback;
    useRef: typeof useRef;
    StrictMode: typeof StrictMode;
    createElement: typeof createElement;
    Fragment: any;
  };
  export default ReactDefault;
}

declare module "react/jsx-runtime" {
  export function jsx(type: any, props: any, key?: any): any;
  export function jsxs(type: any, props: any, key?: any): any;
  export const Fragment: any;
  export namespace JSX {
    export type ElementType = any;
    export interface Element {
      [key: string]: any;
    }
    export interface ElementAttributesProperty {
      props: {};
    }
    export interface ElementChildrenAttribute {
      children: any;
    }
    export interface IntrinsicAttributes {
      key?: any;
      children?: any;
    }
    export interface IntrinsicElements {
      [elemName: string]: any;
    }
  }
}

declare module "react/jsx-dev-runtime" {
  export function jsxDEV(
    type: any,
    props: any,
    key?: any,
    isStaticChildren?: boolean,
    source?: any,
    self?: any,
  ): any;
  export const Fragment: any;
  export namespace JSX {
    export type ElementType = any;
    export interface Element {
      [key: string]: any;
    }
    export interface ElementAttributesProperty {
      props: {};
    }
    export interface ElementChildrenAttribute {
      children: any;
    }
    export interface IntrinsicAttributes {
      key?: any;
      children?: any;
    }
    export interface IntrinsicElements {
      [elemName: string]: any;
    }
  }
}

declare module "react-dom/client" {
  export function createRoot(container: Element | DocumentFragment): {
    render(children: any): void;
    unmount(): void;
  };
  const ReactDOMClient: {
    createRoot: typeof createRoot;
  };
  export default ReactDOMClient;
}

declare module "@supabase/supabase-js" {
  export interface SupabaseClient {
    from(table: string): any;
    channel(name: string): { on(type: string, filter: Record<string, string>, callback: (payload: any) => void): any; subscribe(callback?: (status: string) => void): any };
    removeChannel(channel: any): Promise<unknown>;
    rpc(
      fn: string,
      params?: Record<string, any>,
    ): Promise<{ data: any; error: any }>;
    storage: {
      from(bucket: string): {
        upload(
          path: string,
          body: any,
          options?: Record<string, any>,
        ): Promise<{ data: any; error: any }>;
        createSignedUrl(
          path: string,
          expiresIn: number,
        ): Promise<{ data: { signedUrl: string } | null; error: any }>;
        getPublicUrl(path: string): { data: { publicUrl: string } };
        list(path?: string): Promise<{ data: any[]; error: any }>;
      };
    };
    functions: {
      invoke(
        fnName: string,
        options?: { body?: any; headers?: Record<string, string> },
      ): Promise<{ data: any; error: any }>;
    };
    auth: {
      getSession(): Promise<{ data: { session: any }; error: any }>;
      getUser(jwt?: string): Promise<{ data: { user: any }; error: any }>;
      signInWithPassword(credentials: {
        email: string;
        password: string;
      }): Promise<{ data: any; error: any }>;
      signOut(options?: { scope?: "local" | "global" | "others" }): Promise<{ error: any }>;
      onAuthStateChange(callback: (event: string, session: any) => void): { data: { subscription: { unsubscribe(): void } } };
      resetPasswordForEmail(email: string, options?: { redirectTo?: string }): Promise<{ data: any; error: any }>;
      updateUser(attributes: { password?: string }): Promise<{ data: any; error: any }>;
      admin: any;
    };
  }
  export function createClient(
    supabaseUrl: string,
    supabaseKey: string,
    options?: Record<string, any>,
  ): SupabaseClient;
}

declare module "zod" {
  export const z: any;
  export namespace z {
    export type infer<T> = any;
  }
}

declare module "vite" {
  export function defineConfig(config: any): any;
  export function loadEnv(mode: string, cwd: string, prefix?: string): Record<string, string>;
}

declare module "@vitejs/plugin-react" {
  const reactPlugin: any;
  export default reactPlugin;
}
