/// <reference types="vite/client" />
import styles from './styles.css?inline';
import { NexoWidget } from './widget';
import type { WidgetOptions } from './widget';

const VERSION = '0.1.0';
const STYLE_ID = 'nexo-inbox-widget-styles';

export interface NexoWidgetGlobal {
  version: string;
  mount: (attrs?: Record<string, string | undefined>, options?: WidgetOptions) => NexoWidget;
  instances: NexoWidget[];
}

declare global {
  interface Window {
    NexoInboxWidget?: NexoWidgetGlobal;
  }
}

function injectStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = styles;
  document.head.appendChild(style);
}

/** Lee los atributos data-* del <script> que está ejecutando el bundle. */
function captureScriptAttributes(): Record<string, string | undefined> {
  const script = document.currentScript;
  const attrs: Record<string, string | undefined> = {};
  if (!(script instanceof HTMLScriptElement)) return attrs;
  for (const attribute of Array.from(script.attributes)) {
    if (attribute.name.startsWith('data-')) attrs[attribute.name] = attribute.value;
  }
  return attrs;
}

// currentScript solo es fiable durante la evaluación síncrona del script.
const initialAttributes = captureScriptAttributes();

function mount(
  attrs: Record<string, string | undefined> = {},
  options: WidgetOptions = {},
): NexoWidget {
  injectStyles();
  const widget = NexoWidget.fromAttributes({ ...initialAttributes, ...attrs }, options);
  widget.mount();
  window.NexoInboxWidget?.instances.push(widget);
  return widget;
}

function boot(): void {
  if ((initialAttributes['data-auto-init'] ?? '').toLowerCase() === 'false') return;
  mount();
}

window.NexoInboxWidget = { version: VERSION, mount, instances: [] };

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}

export { NexoWidget };
export type { WidgetOptions };
