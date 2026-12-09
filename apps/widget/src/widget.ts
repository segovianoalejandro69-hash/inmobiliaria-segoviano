/**
 * Widget de chat embebible de Nexo Inbox.
 *
 * Usa exclusivamente los endpoints públicos del CONTRATO.md:
 *   GET  /public/widget/config/:widgetId
 *   POST /public/widget/conversations
 *   POST /public/widget/messages
 * La lectura de historial (polling) usa una extensión opcional de solo lectura
 * configurable con data-poll-url; si no existe, se desactiva sin ruido.
 */

import {
  buildApiUrl,
  buildConversationPayload,
  buildMessagePayload,
  describeError,
  formatTime,
  normalizeApiUrl,
  normalizeColor,
  parseBooleanAttribute,
  parseWidgetAttributes,
  sanitizeText,
  sortMessages,
  storageKey,
  toIncomingMessage,
  type IncomingMessage,
  type WidgetConfig,
} from './utils';

type ConnectionState = 'connecting' | 'online' | 'sending' | 'offline';

interface ServerConfig {
  enabled?: boolean;
  title?: string;
  subtitle?: string;
  color?: string;
  greeting?: string;
}

interface StartConversationResponse {
  conversationId: string;
  message?: unknown;
}

interface SocketLike {
  on(event: string, callback: (payload: unknown) => void): void;
  emit(event: string, payload?: unknown): void;
  disconnect(): void;
}

type SocketFactory = (url: string, options?: Record<string, unknown>) => SocketLike;

export interface WidgetIdentity {
  name?: string;
  email?: string;
  attributes?: Record<string, unknown>;
}

export interface WidgetOptions extends WidgetIdentity {
  pollingIntervalMs?: number;
  socketEnabled?: boolean;
}

const STATUS_TEXT: Record<ConnectionState, string> = {
  connecting: 'Conectando…',
  online: 'En línea',
  sending: 'Enviando…',
  offline: 'Sin conexión',
};

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function icon(name: 'chat' | 'send' | 'close' | 'retry'): SVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('nw-icon');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const paths: Record<typeof name, string> = {
    chat: 'M12 3C6.9 3 3 6.4 3 10.6c0 2.3 1.2 4.4 3.1 5.8L6 20l3.8-1.6c.7.2 1.4.3 2.2.3 5.1 0 9-3.4 9-7.6S17.1 3 12 3Z',
    send: 'M4 12.5 20 4l-6.2 16-2.6-6.4L4 12.5Z',
    close: 'M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12 19 6.4 17.6 5 12 10.6 6.4 5Z',
    retry: 'M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7Z',
  };
  path.setAttribute('d', paths[name]);
  svg.appendChild(path);
  return svg;
}

export class NexoWidget {
  private readonly config: WidgetConfig;
  private readonly identity: WidgetIdentity;
  private readonly options: WidgetOptions;
  private readonly explicitAttributes: Set<string>;
  private readonly listeners = new AbortController();

  private root!: HTMLDivElement;
  private panel!: HTMLElement;
  private launcher!: HTMLButtonElement;
  private badge!: HTMLSpanElement;
  private titleNode!: HTMLHeadingElement;
  private subtitleNode!: HTMLParagraphElement;
  private greetingNode!: HTMLDivElement;
  private messageList!: HTMLDivElement;
  private statusText!: HTMLSpanElement;
  private statusDot!: HTMLSpanElement;
  private errorBox!: HTMLDivElement;
  private errorText!: HTMLSpanElement;
  private retryButton!: HTMLButtonElement;
  private form!: HTMLFormElement;
  private input!: HTMLTextAreaElement;
  private sendButton!: HTMLButtonElement;

  private conversationId: string | null = null;
  private messages: IncomingMessage[] = [];
  private seenIds = new Set<string>();
  private socket: SocketLike | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private unread = 0;
  private isOpen = false;
  private isSending = false;
  private isMounted = false;
  private isDisabled = false;
  private socketAttempted = false;
  private socketConnected = false;
  private pollingDisabled = false;
  private retryAction: (() => Promise<void>) | null = null;
  private statusOverrideTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    attrs: Readonly<Record<string, string | undefined>> = {},
    options: WidgetOptions = {},
  ) {
    this.config = parseWidgetAttributes(attrs);
    this.identity = {
      name: options.name ?? attrs['data-name'],
      email: options.email ?? attrs['data-email'],
      attributes: options.attributes,
    };
    this.options = options;
    this.explicitAttributes = new Set(
      Object.keys(attrs).filter((key) => {
        const value = attrs[key];
        return typeof value === 'string' && value.trim() !== '';
      }),
    );
    this.root = this.buildDom();
  }

  static fromAttributes(
    attrs: Readonly<Record<string, string | undefined>>,
    options: WidgetOptions = {},
  ): NexoWidget {
    return new NexoWidget(attrs, options);
  }

  /** Inserta el widget en el DOM y empieza a cargar la configuración pública. */
  mount(): void {
    if (this.isMounted) return;
    this.isMounted = true;
    document.body.appendChild(this.root);
    this.attachEvents();
    this.applyConfigToDom();
    void this.initialize();
  }

  /** Abre el panel (y enfoca el campo de escritura). */
  open(): void {
    if (this.isDisabled) return;
    this.isOpen = true;
    this.panel.hidden = false;
    this.panel.setAttribute('aria-hidden', 'false');
    this.launcher.setAttribute('aria-expanded', 'true');
    this.launcher.setAttribute('aria-label', 'Cerrar chat');
    this.root.classList.add('nw-root--open');
    this.unread = 0;
    this.updateBadge();
    this.scrollToBottom();
    this.input.focus();
  }

  /** Cierra el panel y devuelve el foco al botón flotante. */
  close(): void {
    this.isOpen = false;
    this.panel.hidden = true;
    this.panel.setAttribute('aria-hidden', 'true');
    this.launcher.setAttribute('aria-expanded', 'false');
    this.launcher.setAttribute('aria-label', 'Abrir chat');
    this.root.classList.remove('nw-root--open');
    this.launcher.focus();
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  /** Libera temporizadores, sockets y escuchas. */
  destroy(): void {
    this.listeners.abort();
    this.stopPolling();
    this.socket?.disconnect();
    this.socket = null;
    if (this.statusOverrideTimer !== null) clearTimeout(this.statusOverrideTimer);
    this.root.remove();
    this.isMounted = false;
  }

  // ---------------------------------------------------------------- DOM

  private buildDom(): HTMLDivElement {
    const root = element('div', `nw-root nw-root--${this.config.position}`);
    root.setAttribute('data-nx-widget', this.config.widgetId);

    const panel = element('section', 'nw-panel');
    panel.id = `nw-panel-${this.config.widgetId}`;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-labelledby', `nw-title-${this.config.widgetId}`);
    panel.setAttribute('aria-hidden', 'true');
    panel.hidden = true;

    const header = element('header', 'nw-header');
    const brand = element('div', 'nw-brand');
    const avatar = element('span', 'nw-avatar', 'N');
    avatar.setAttribute('aria-hidden', 'true');
    const headingGroup = element('div', 'nw-heading-group');
    const title = element('h2', 'nw-title', this.config.title);
    title.id = `nw-title-${this.config.widgetId}`;
    const subtitle = element('p', 'nw-subtitle', this.config.subtitle);
    headingGroup.append(title, subtitle);
    brand.append(avatar, headingGroup);

    const closeButton = element('button', 'nw-close');
    closeButton.type = 'button';
    closeButton.setAttribute('aria-label', 'Cerrar chat');
    closeButton.appendChild(icon('close'));
    header.append(brand, closeButton);

    const greeting = element('div', 'nw-greeting');
    const list = element('div', 'nw-messages');
    list.setAttribute('role', 'log');
    list.setAttribute('aria-live', 'polite');
    list.setAttribute('aria-relevant', 'additions');
    list.setAttribute('aria-label', 'Mensajes del chat');

    const status = element('div', 'nw-status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    const dot = element('span', 'nw-status-dot');
    dot.setAttribute('aria-hidden', 'true');
    const statusText = element('span', 'nw-status-text', STATUS_TEXT.connecting);
    status.append(dot, statusText);

    const errorBox = element('div', 'nw-error');
    errorBox.setAttribute('role', 'alert');
    const errorText = element('span', 'nw-error-text', '');
    const retry = element('button', 'nw-retry', 'Reintentar');
    retry.type = 'button';
    retry.appendChild(icon('retry'));
    errorBox.append(errorText, retry);
    errorBox.hidden = true;

    const form = element('form', 'nw-composer');
    const label = element('label', 'nw-sr-only', 'Escribe tu mensaje');
    label.htmlFor = `nw-input-${this.config.widgetId}`;
    const input = element('textarea', 'nw-input');
    input.id = `nw-input-${this.config.widgetId}`;
    input.rows = 1;
    input.maxLength = 2000;
    input.placeholder = 'Escribe tu mensaje…';
    input.setAttribute('aria-label', 'Escribe tu mensaje');
    const send = element('button', 'nw-send');
    send.type = 'submit';
    send.setAttribute('aria-label', 'Enviar mensaje');
    send.appendChild(icon('send'));
    form.append(label, input, send);

    const footer = element('footer', 'nw-footer', 'Atendido por Inmobiliaria Segoviano');
    panel.append(header, greeting, list, status, errorBox, form, footer);

    const launcher = element('button', 'nw-launcher');
    launcher.type = 'button';
    launcher.setAttribute('aria-label', 'Abrir chat');
    launcher.setAttribute('aria-expanded', 'false');
    launcher.setAttribute('aria-controls', panel.id);
    launcher.appendChild(icon('chat'));
    const badge = element('span', 'nw-badge');
    badge.hidden = true;
    badge.setAttribute('aria-hidden', 'true');
    launcher.appendChild(badge);

    root.append(panel, launcher);

    this.panel = panel;
    this.launcher = launcher;
    this.badge = badge;
    this.titleNode = title;
    this.subtitleNode = subtitle;
    this.greetingNode = greeting;
    this.messageList = list;
    this.statusText = statusText;
    this.statusDot = dot;
    this.errorBox = errorBox;
    this.errorText = errorText;
    this.retryButton = retry;
    this.form = form;
    this.input = input;
    this.sendButton = send;

    return root;
  }

  private applyConfigToDom(): void {
    this.titleNode.textContent = this.config.title;
    this.subtitleNode.textContent = this.config.subtitle;
    this.greetingNode.textContent = this.config.greeting;
    this.root.style.setProperty('--nw-color', this.config.color);
    this.root.className = `nw-root nw-root--${this.config.position}${this.isOpen ? ' nw-root--open' : ''}`;
  }

  private attachEvents(): void {
    const signal = this.listeners.signal;
    this.launcher.addEventListener('click', () => this.toggle(), { signal });
    this.panel.querySelector('.nw-close')?.addEventListener('click', () => this.close(), { signal });
    this.retryButton.addEventListener('click', () => void this.retry(), { signal });
    this.form.addEventListener('submit', (event) => {
      event.preventDefault();
      void this.sendCurrentMessage();
    }, { signal });

    this.input.addEventListener('input', () => this.resizeInput(), { signal });
    this.input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        void this.sendCurrentMessage();
      }
    }, { signal });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.isOpen) this.close();
    }, { signal });
  }

  private resizeInput(): void {
    this.input.style.height = 'auto';
    this.input.style.height = `${Math.min(this.input.scrollHeight, 120)}px`;
  }

  private scrollToBottom(): void {
    this.messageList.scrollTop = this.messageList.scrollHeight;
  }

  // ----------------------------------------------------------- Estado UI

  private setStatus(state: ConnectionState, override?: string): void {
    if (this.statusOverrideTimer !== null) {
      clearTimeout(this.statusOverrideTimer);
      this.statusOverrideTimer = null;
    }
    this.statusText.textContent = override ?? STATUS_TEXT[state];
    this.root.setAttribute('data-connection', state);
    if (override) {
      this.statusOverrideTimer = setTimeout(() => {
        this.restoreStatus();
        this.statusOverrideTimer = null;
      }, 2000);
    }
  }

  private restoreStatus(): void {
    const state: ConnectionState = this.isSending ? 'sending' : this.socketConnected ? 'online' : 'offline';
    this.statusText.textContent = STATUS_TEXT[state];
    this.root.setAttribute('data-connection', state);
  }

  private showError(message: string, retry: () => Promise<void>): void {
    this.errorText.textContent = message;
    this.errorBox.hidden = false;
    this.retryAction = retry;
    this.restoreStatus();
  }

  private clearError(): void {
    this.errorBox.hidden = true;
    this.errorText.textContent = '';
    this.retryAction = null;
  }

  private async retry(): Promise<void> {
    const action = this.retryAction;
    if (!action) return;
    this.clearError();
    await action();
  }

  private updateBadge(): void {
    this.badge.textContent = String(this.unread);
    this.badge.hidden = this.unread === 0;
    this.launcher.setAttribute(
      'aria-label',
      this.unread > 0 ? `Abrir chat, ${this.unread} mensajes nuevos` : 'Abrir chat',
    );
  }

  // -------------------------------------------------------- Inicialización

  private async initialize(): Promise<void> {
    this.setStatus('connecting');
    try {
      await this.loadServerConfig();
    } catch {
      // Si la API no responde, el widget sigue usable con la configuración local.
      this.restoreStatus();
    }
    if (this.isDisabled) return;

    const storedId = this.readStoredConversationId();
    if (storedId) {
      this.conversationId = storedId;
      try {
        await this.loadHistory();
      } catch {
        // Historial opcional: no mostramos errores al usuario por él.
      }
    }

    this.restoreStatus();
    this.startRealtime();
  }

  private async loadServerConfig(): Promise<void> {
    const url = buildApiUrl(
      this.config.apiUrl,
      `/public/widget/config/${encodeURIComponent(this.config.widgetId)}`,
    );
    const data = await this.requestJson<ServerConfig>(url);

    if (data.enabled === false) {
      this.isDisabled = true;
      this.root.hidden = true;
      return;
    }

    const apply = (
      attribute: string,
      value: string | undefined,
      target: 'title' | 'subtitle' | 'greeting',
    ): void => {
      if (typeof value !== 'string' || value.trim() === '' || this.explicitAttributes.has(attribute)) return;
      this.config[target] = value.trim();
    };
    apply('data-title', data.title, 'title');
    apply('data-subtitle', data.subtitle, 'subtitle');
    apply('data-greeting', data.greeting, 'greeting');
    if (typeof data.color === 'string' && !this.explicitAttributes.has('data-color')) {
      this.config.color = normalizeColor(data.color, this.config.color);
    }
    this.applyConfigToDom();
  }

  private readStoredConversationId(): string | null {
    try {
      return window.localStorage.getItem(storageKey(this.config.widgetId));
    } catch {
      return null; // localStorage bloqueado (modo privado, iframes, etc.)
    }
  }

  private storeConversationId(id: string): void {
    try {
      window.localStorage.setItem(storageKey(this.config.widgetId), id);
    } catch {
      // La conversación sigue funcionando en memoria durante la sesión.
    }
  }

  private async requestJson<T>(url: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(url, { ...init, headers });
    if (!response.ok) {
      let detail = '';
      try {
        detail = (await response.text()).slice(0, 160);
      } catch {
        // Cuerpo ilegible: se ignora.
      }
      throw new Error(`HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
    }
    return (await response.json()) as T;
  }

  // ------------------------------------------------------------- Mensajes

  private renderMessage(message: IncomingMessage, pending = false): HTMLElement {
    const own = this.isOwnMessage(message);
    const item = element(
      'div',
      `nw-message ${own ? 'nw-message--own' : 'nw-message--agent'}${pending ? ' nw-message--pending' : ''}`,
    );
    const bubble = element('div', 'nw-bubble');
    const text = element('p', 'nw-bubble-text', message.body);
    const time = element('span', 'nw-bubble-time', formatTime(message.createdAt));
    bubble.append(text, time);
    item.appendChild(bubble);
    this.messageList.appendChild(item);
    this.scrollToBottom();
    return item;
  }

  private isOwnMessage(message: IncomingMessage): boolean {
    if (message.senderType) return message.senderType === 'CONTACT';
    return message.direction === 'INBOUND';
  }

  private ingest(message: IncomingMessage, countAsUnread: boolean): void {
    if (!message.id || this.seenIds.has(message.id)) return;
    this.seenIds.add(message.id);
    this.messages.push(message);
    this.renderMessage(message);
    if (countAsUnread && !this.isOwnMessage(message) && !this.isOpen) {
      this.unread += 1;
      this.updateBadge();
    }
  }

  private async sendCurrentMessage(): Promise<void> {
    if (this.isSending || this.isDisabled) return;
    const raw = this.input.value;
    const text = sanitizeText(raw);
    if (!text) return;

    this.clearError();
    this.isSending = true;
    this.sendButton.disabled = true;
    this.setStatus('sending');

    const pendingBubble = this.renderMessage(
      {
        id: `pending-${Date.now()}`,
        conversationId: this.conversationId ?? '',
        body: text,
        senderType: 'CONTACT',
        direction: 'INBOUND',
        createdAt: new Date().toISOString(),
      },
      true,
    );

    const operation = async (): Promise<void> => {
      if (!this.conversationId) {
        const response = await this.requestJson<StartConversationResponse>(
          buildApiUrl(this.config.apiUrl, '/public/widget/conversations'),
          {
            method: 'POST',
            body: JSON.stringify(
              buildConversationPayload({
                name: this.identity.name,
                email: this.identity.email,
                message: text,
                attributes: this.identity.attributes,
              }),
            ),
          },
        );
        if (!response.conversationId) throw new Error('La API no devolvió conversationId');
        this.conversationId = response.conversationId;
        this.storeConversationId(response.conversationId);
        pendingBubble.remove();
        const created = toIncomingMessage(response.message);
        if (created) this.ingest(created, false);
        this.startRealtime();
      } else {
        const response = await this.requestJson<unknown>(
          buildApiUrl(this.config.apiUrl, '/public/widget/messages'),
          {
            method: 'POST',
            body: JSON.stringify(buildMessagePayload(this.conversationId, text)),
          },
        );
        pendingBubble.remove();
        const saved = toIncomingMessage(response);
        if (saved && !this.seenIds.has(saved.id)) this.ingest(saved, false);
      }
    };

    try {
      await operation();
      this.input.value = '';
      this.resizeInput();
      this.input.focus();
      this.restoreStatus();
    } catch (error) {
      pendingBubble.remove();
      this.input.value = raw;
      this.resizeInput();
      this.showError(`No se pudo enviar el mensaje (${describeError(error)}).`, operation);
    } finally {
      this.isSending = false;
      this.sendButton.disabled = false;
    }
  }

  // ---------------------------------------------------- Realtime / polling

  private startRealtime(): void {
    if (this.socketAttempted || !this.conversationId || this.isDisabled) return;
    this.socketAttempted = true;

    const socketEnabled = parseBooleanAttribute(
      this.options.socketEnabled === undefined ? undefined : String(this.options.socketEnabled),
      true,
    );
    const globalWithIo = globalThis as typeof globalThis & { io?: SocketFactory };

    if (socketEnabled && typeof globalWithIo.io === 'function') {
      try {
        const base = this.config.socketUrl || normalizeApiUrl(this.config.apiUrl).replace(/\/api\/v1$/, '');
        const socket = globalWithIo.io(`${base}/inbox`, {
          transports: ['websocket', 'polling'],
          reconnection: true,
        });
        this.socket = socket;

        socket.on('connect', () => {
          this.socketConnected = true;
          socket.emit('conversation:open', { conversationId: this.conversationId });
          this.restoreStatus();
        });
        socket.on('disconnect', () => {
          this.socketConnected = false;
          this.restoreStatus();
        });
        socket.on('message:new', (payload: unknown) => {
          const message = toIncomingMessage(payload);
          if (message && (!message.conversationId || message.conversationId === this.conversationId)) {
            this.ingest(message, !this.isOpen);
          }
        });
        socket.on('typing', () => this.setStatus('online', 'El agente está escribiendo…'));
        this.restoreStatus();
        return;
      } catch {
        this.socket = null;
      }
    }

    // Sin socket.io-client disponible: sondeo cada 4 segundos por defecto.
    this.startPolling();
  }

  private pollEndpoint(): string {
    if (this.config.pollUrl) {
      return this.config.pollUrl.replace('{conversationId}', encodeURIComponent(this.conversationId ?? ''));
    }
    return buildApiUrl(
      this.config.apiUrl,
      `/public/widget/conversations/${encodeURIComponent(this.conversationId ?? '')}/messages`,
    );
  }

  private async loadHistory(): Promise<void> {
    if (!this.conversationId) return;
    const data = await this.requestJson<unknown>(this.pollEndpoint());
    const items: unknown[] = Array.isArray(data)
      ? data
      : typeof data === 'object' && data !== null && Array.isArray((data as { items?: unknown[] }).items)
        ? (data as { items: unknown[] }).items
        : [];
    const normalized = items
      .map((item) => toIncomingMessage(item))
      .filter((message): message is IncomingMessage => message !== null);
    for (const message of sortMessages(normalized)) {
      this.ingest(message, false);
    }
  }

  private startPolling(): void {
    if (this.pollTimer !== null || this.pollingDisabled || !this.conversationId) return;
    const interval = this.options.pollingIntervalMs ?? 4000;
    this.pollTimer = setInterval(() => void this.pollOnce(), interval);
  }

  private async pollOnce(): Promise<void> {
    if (!this.conversationId) return;
    try {
      await this.loadHistory();
    } catch (error) {
      // La extensión de lectura es opcional: un 404 la desactiva silenciosamente.
      if (describeError(error).startsWith('HTTP 404')) {
        this.pollingDisabled = true;
        this.stopPolling();
      }
    }
  }

  private stopPolling(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }
}
