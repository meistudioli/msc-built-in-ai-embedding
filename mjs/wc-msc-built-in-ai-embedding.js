import { _wcl } from 'https://unpkg.com/msc-built-in-ai-prompt/mjs/common-lib.js';
import { _wccss } from 'https://unpkg.com/msc-built-in-ai-prompt/mjs/common-css.js';

const defaults = {};
const booleanAttrs = []; // booleanAttrs default should be false
const objectAttrs = [];
const customEvents = {
  ready: 'msc-built-in-ai-embedding-ready',
  progress: 'msc-built-in-ai-embedding-download-progress',
};
const supported = !!window.SemanticEmbedder;
const supportedParams = supported
  ? await window.SemanticEmbedder?.params?.()
  : {}
const embeddingSpace = (
  supportedParams?.supportedSpaces?.find(({ shutdownDate }) => shutdownDate == null) ??
  supportedParams?.supportedSpaces?.[0]
)?.embeddingSpace;

const template = document.createElement('template');
template.innerHTML = `
<style>
${_wccss}

:host {
  --display: none;

  position: relative;
  inline-size: fit-content;
  display: var(--display);
}

:host([data-status]:not([data-status=unsupported],[data-status=available],[data-status=unavailable])) {
  --display: block;
}

.main {
  inline-size: fit-content;
  block-size: fit-content;
}
</style>

<div class="main" ontouchstart="">
  <slot></slot>
</div>
`;

export class MscBuiltInAiEmbedding extends HTMLElement {
  #data;
  #nodes;
  #config;
  #resolveReady;

  constructor(config) {
    super();

    // template
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.appendChild(template.content.cloneNode(true));

    // data
    this.#data = {
      controller: '',
      embedder: ''
    };

    // nodes
    this.#nodes = {
      slot: this.shadowRoot.querySelector('slot')
    };

    // config
    this.#config = {
      ...defaults,
      ...config // new MscBuiltInAiEmbedding(config)
    };

    // evts
    this._onClick = this._onClick.bind(this);

    this.ready = new Promise((resolve) => {
      this.#resolveReady = resolve;
    });
  }

  async connectedCallback() {
    this.#data.controller.abort?.();
    this.#data.controller = new AbortController();
    const { signal } = this.#data.controller;
    const { config, error } = await _wcl.getWCConfig(this);

    if (signal.aborted) {
      return;
    }

    if (error) {
      console.warn(`${_wcl.classToTagName(this.constructor.name)}: ${error}`);
      this.#resolveReady?.(undefined);
      this.remove();
      return;
    } else {
      this.#config = {
        ...this.#config,
        ...config
      };
    }

    // upgradeProperty
    Object.keys(defaults).forEach((key) => this.#upgradeProperty(key));

    // evts
    this.#nodes.slot.addEventListener('click', this._onClick, { signal });
  
    // init
    await this.#statusCheck();

    if (signal.aborted) {
      return;
    }

    this.#resolveReady?.(this.status);

    if (this.status === 'available') {
      this.#fireEvent(customEvents.ready);
    }
  }

  disconnectedCallback() {
    this.#resolveReady?.(undefined);
    this.#data.controller.abort?.();
    this.destroy();
  }

  static get observedAttributes() {
    return Object.keys(defaults); // MscBuiltInAiEmbedding.observedAttributes
  }

  static get supportedEvents() {
    return Object.keys(customEvents).map(
      (key) => {
        return customEvents[key];
      }
    );
  }

  #upgradeProperty(prop) {
    let value;

    if (MscBuiltInAiEmbedding.observedAttributes.includes(prop)) {
      if (Object.prototype.hasOwnProperty.call(this, prop)) {
        value = this[prop];
        delete this[prop];
      } else {
        if (booleanAttrs.includes(prop)) {
          value = (this.hasAttribute(prop) || this.#config[prop]) ? true : false;
        } else if (objectAttrs.includes(prop)) {
          value = this.hasAttribute(prop) ? this.getAttribute(prop) : JSON.stringify(this.#config[prop]);
        } else {
          value = this.hasAttribute(prop) ? this.getAttribute(prop) : this.#config[prop];
        }
      }

      this[prop] = value;
    }
  }

  async #statusCheck() {
    const status = !supported
      ? 'unsupported'
      : await window.SemanticEmbedder.availability({ embeddingSpace });

    this.#setStatus(status);
  }

  get status() {
    return this.#config.status;
  }

  #fireEvent(evtName, detail) {
    this.dispatchEvent(new CustomEvent(evtName,
      {
        bubbles: true,
        composed: true,
        ...(detail && { detail })
      }
    ));
  }

  #setStatus(status) {
    this.#config.status = status;
    this.dataset.status = status;
  }

  async #progress(evt) {
    const { loaded, total = 1 } = evt;
    const progress = Math.floor((loaded / total) * 100);

    if (progress === 100) {
      if (this.status === 'available') {
        return;
      }

      this.toggleAttribute('data-progress', false);
      await this.#statusCheck();
      this.#fireEvent(customEvents.ready);
    } else {
      this.#setStatus('downloading');
      this.dataset.progress = progress;
      this.#fireEvent(customEvents.progress, { progress });
    }
  }

  async _onClick() {
    if (['unavailable', 'unsupported'].includes(this.status)) {
      throw new Error(`The current browser does not support the Built-in AI Semantic Embedder API.`);
    }

    await this.#statusCheck();

    if (this.status === 'downloadable') {
      await this.create();
    }
  }

  destroy() {
    this.#data.embedder?.destroy?.();
    this.#data.embedder = null;
  }

  async create(option = {}) {
    if (['unavailable', 'unsupported'].includes(this.status)) {
      throw new Error(`The current browser does not support the Built-in AI Semantic Embedder API.`);
    }

    this.destroy();

    try {
      const embedder = await window.SemanticEmbedder.create({
        embeddingSpace,
        ...option,
        monitor: (m) => {
          m.addEventListener('downloadprogress', (evt) => {
            this.#progress(evt);
          });
        },
      });

      this.#data.embedder = embedder;
    } catch (err) {
      this.toggleAttribute('data-progress', false);
      await this.#statusCheck();
      throw err;
    }
  }

  async embed(data, option = {}) {
    if (['unavailable', 'unsupported'].includes(this.status)) {
      throw new Error(`The current browser does not support the Built-in AI Semantic Embedder API.`);
    }

    if (!this.#data.embedder?.embed) {
      await this.create();
    }

    return this.#data.embedder.embed(data, option);
  }

  cosineSimilarity(vecA, vecB) {
    if (!vecA || !vecB || vecA.length !== vecB.length) {
      return 0;
    }

    let dotProduct = 0, normA = 0, normB = 0;
    for (let i = 0; i < vecA.length; i++) {
      dotProduct += vecA[i] * vecB[i];
      normA += vecA[i] * vecA[i];
      normB += vecB[i] * vecB[i];
    }

    if (normA === 0 || normB === 0) {
      return 0;
    }

    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  }
}

// define web component
const S = _wcl.supports();
const T = _wcl.classToTagName('MscBuiltInAiEmbedding');
if (S.customElements && S.shadowDOM && S.template && !window.customElements.get(T)) {
  window.customElements.define(_wcl.classToTagName('MscBuiltInAiEmbedding'), MscBuiltInAiEmbedding);
}