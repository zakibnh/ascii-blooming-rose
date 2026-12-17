import { DEFAULT_CONFIG, parseUrlParams, type DedicationParams } from '../config.ts';
import type { FrameTelemetry } from '../rose/renderer.ts';
import { renderCodeSnippet, type CodeTab } from './codeView.ts';

export interface HudCallbacks {
  onReplay: () => void;
  onToggleFpsMode: () => boolean; // returns true if locked to 30fps
}

export class TerminalHud {
  private elTime: HTMLElement;
  private elSignature: HTMLElement;
  private elBloom: HTMLElement;
  private elSway: HTMLElement;
  private elLetters: HTMLElement;
  private elFps: HTMLElement;
  private elDragHint: HTMLElement;

  // Dedication banner
  private elDedicationBanner: HTMLElement;
  private elDedicationTo: HTMLElement;
  private elDedicationMsg: HTMLElement;
  private elDedicationFrom: HTMLElement;

  // Code drawer
  private elCodeDrawer: HTMLElement;
  private elCodeContent: HTMLElement;
  private btnCode: HTMLButtonElement;
  private activeTab: CodeTab = 'reveal';
  private codeOpen = false;
  private lastCodeUpdateMs = 0;

  // Share modal
  private elModal: HTMLElement;
  private inputTo: HTMLInputElement;
  private inputFrom: HTMLInputElement;
  private inputMsg: HTMLInputElement;
  private inputShareUrl: HTMLInputElement;
  private btnCopyUrl: HTMLButtonElement;

  private locked30 = false;
  private dedication: DedicationParams;
  private callbacks: HudCallbacks;

  constructor(callbacks: HudCallbacks) {
    this.callbacks = callbacks;
    this.dedication = parseUrlParams();

    this.elTime = this.mustGet('hud-time');
    this.elSignature = this.mustGet('hud-signature');
    this.elBloom = this.mustGet('hud-bloom');
    this.elSway = this.mustGet('hud-sway');
    this.elLetters = this.mustGet('hud-letters');
    this.elFps = this.mustGet('hud-fps');
    this.elDragHint = this.mustGet('drag-hint');

    this.elDedicationBanner = this.mustGet('dedication-banner');
    this.elDedicationTo = this.mustGet('dedication-to');
    this.elDedicationMsg = this.mustGet('dedication-msg');
    this.elDedicationFrom = this.mustGet('dedication-from');

    this.elCodeDrawer = this.mustGet('code-drawer');
    this.elCodeContent = this.mustGet('code-content');
    this.btnCode = this.mustGet('btn-code') as HTMLButtonElement;

    this.elModal = this.mustGet('share-modal');
    this.inputTo = this.mustGet('input-to') as HTMLInputElement;
    this.inputFrom = this.mustGet('input-from') as HTMLInputElement;
    this.inputMsg = this.mustGet('input-msg') as HTMLInputElement;
    this.inputShareUrl = this.mustGet('share-url-output') as HTMLInputElement;
    this.btnCopyUrl = this.mustGet('btn-copy-url') as HTMLButtonElement;

    this.applyDedication(this.dedication);
    this.bindEvents();
    this.scheduleDragHintFade();
  }

  private mustGet(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing HUD element #${id}`);
    return el;
  }

  private bindEvents(): void {
    const btnReplay = this.mustGet('btn-replay');
    const btnShare = this.mustGet('btn-share');
    const btnCodeClose = this.mustGet('btn-code-close');
    const btnFpsToggle = this.mustGet('btn-fps-toggle');
    const btnModalClose = this.mustGet('btn-modal-close');
    const btnClear = this.mustGet('btn-clear-dedication');
    const form = this.mustGet('share-form');

    btnReplay.addEventListener('click', () => this.callbacks.onReplay());

    this.btnCode.addEventListener('click', () => this.toggleCodeDrawer());
    btnCodeClose.addEventListener('click', () => this.toggleCodeDrawer(false));

    // Code drawer tabs
    const tabs = this.elCodeDrawer.querySelectorAll<HTMLButtonElement>('.code-tab');
    tabs.forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        const nextTab = tabBtn.dataset.tab as CodeTab | undefined;
        if (!nextTab) return;
        this.activeTab = nextTab;
        tabs.forEach((b) => b.classList.toggle('active', b === tabBtn));
        this.lastCodeUpdateMs = 0; // force immediate refresh
      });
    });

    // FPS mode toggle (live measured vs locked 30 fps)
    btnFpsToggle.addEventListener('click', () => {
      this.locked30 = this.callbacks.onToggleFpsMode();
      btnFpsToggle.classList.toggle('locked', this.locked30);
    });

    // Personalize / Share modal
    btnShare.addEventListener('click', () => this.openModal());
    btnModalClose.addEventListener('click', () => this.closeModal());
    this.elModal.addEventListener('click', (e) => {
      if (e.target === this.elModal) this.closeModal();
    });

    const syncUrl = () => {
      this.inputShareUrl.value = this.buildShareUrl(
        this.inputTo.value.trim(),
        this.inputFrom.value.trim(),
        this.inputMsg.value.trim()
      );
      this.btnCopyUrl.textContent = 'copy';
    };

    this.inputTo.addEventListener('input', syncUrl);
    this.inputFrom.addEventListener('input', syncUrl);
    this.inputMsg.addEventListener('input', syncUrl);

    this.btnCopyUrl.addEventListener('click', async () => {
      const url = this.inputShareUrl.value;
      try {
        await navigator.clipboard.writeText(url);
        this.btnCopyUrl.textContent = 'copied!';
        setTimeout(() => {
          this.btnCopyUrl.textContent = 'copy';
        }, 1800);
      } catch {
        this.inputShareUrl.select();
        document.execCommand('copy');
        this.btnCopyUrl.textContent = 'copied!';
        setTimeout(() => {
          this.btnCopyUrl.textContent = 'copy';
        }, 1800);
      }
    });

    btnClear.addEventListener('click', () => {
      this.inputTo.value = '';
      this.inputFrom.value = '';
      this.inputMsg.value = '';
      syncUrl();
      this.dedication = {
        to: '',
        from: '',
        msg: '',
        signature: `${DEFAULT_CONFIG.ownerName} • ${DEFAULT_CONFIG.year}`,
      };
      this.applyDedication(this.dedication);
      window.history.replaceState({}, '', window.location.pathname);
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const to = this.inputTo.value.trim().slice(0, 40);
      const from = this.inputFrom.value.trim().slice(0, 40);
      const msg = this.inputMsg.value.trim().slice(0, 90);
      this.dedication = {
        ...this.dedication,
        to,
        from,
        msg,
      };
      this.applyDedication(this.dedication);

      const newUrl = this.buildShareUrl(to, from, msg);
      try {
        const parsed = new URL(newUrl);
        window.history.replaceState({}, '', `${parsed.pathname}${parsed.search}`);
      } catch {
        // Ignore history update failures on file:// origins
      }

      this.closeModal();
      this.callbacks.onReplay();
    });

    // Keyboard shortcuts (ignored when typing inside inputs)
    window.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

      if (e.key === 'Escape') {
        if (!this.elModal.classList.contains('hidden')) {
          this.closeModal();
        } else if (this.codeOpen) {
          this.toggleCodeDrawer(false);
        }
        return;
      }
      if (inInput || e.metaKey || e.ctrlKey || e.altKey) return;

      const k = e.key.toLowerCase();
      if (k === 'r') this.callbacks.onReplay();
      else if (k === 'c') this.toggleCodeDrawer();
      else if (k === 's') {
        e.preventDefault();
        this.openModal();
      }
    });
  }

  private buildShareUrl(to: string, from: string, msg: string): string {
    const url = new URL(window.location.href);
    url.searchParams.delete('to');
    url.searchParams.delete('from');
    url.searchParams.delete('msg');
    if (to) url.searchParams.set('to', to);
    if (from) url.searchParams.set('from', from);
    if (msg) url.searchParams.set('msg', msg);
    return url.toString();
  }

  private openModal(): void {
    this.inputTo.value = this.dedication.to;
    this.inputFrom.value = this.dedication.from;
    this.inputMsg.value = this.dedication.msg;
    this.inputShareUrl.value = this.buildShareUrl(
      this.dedication.to,
      this.dedication.from,
      this.dedication.msg
    );
    this.btnCopyUrl.textContent = 'copy';
    this.elModal.classList.remove('hidden');
    this.inputTo.focus();
  }

  private closeModal(): void {
    this.elModal.classList.add('hidden');
  }

  public toggleCodeDrawer(forceState?: boolean): void {
    this.codeOpen = forceState !== undefined ? forceState : !this.codeOpen;
    this.elCodeDrawer.classList.toggle('collapsed', !this.codeOpen);
    this.elCodeDrawer.setAttribute('aria-hidden', String(!this.codeOpen));
    this.btnCode.setAttribute('aria-expanded', String(this.codeOpen));
    this.btnCode.classList.toggle('active', this.codeOpen);
    if (this.codeOpen) {
      this.lastCodeUpdateMs = 0;
    }
  }

  public hideDragHint(): void {
    this.elDragHint.classList.add('fade-out');
  }

  private scheduleDragHintFade(): void {
    setTimeout(() => {
      this.elDragHint.classList.add('fade-out');
    }, 9500);
  }

  private applyDedication(d: DedicationParams): void {
    this.elSignature.textContent = d.signature;

    const hasAny = Boolean(d.to || d.from || d.msg);
    this.elDedicationBanner.classList.toggle('hidden', !hasAny);
    if (!hasAny) return;

    this.elDedicationTo.textContent = d.to ? `for ${d.to}` : '';
    this.elDedicationTo.classList.toggle('hidden', !d.to);

    this.elDedicationMsg.textContent = d.msg ? `“${d.msg}”` : '';
    this.elDedicationMsg.classList.toggle('hidden', !d.msg);

    this.elDedicationFrom.textContent = d.from ? `— ${d.from}` : '';
    this.elDedicationFrom.classList.toggle('hidden', !d.from);

    if (d.to) {
      document.title = `A blooming rose for ${d.to} — by zakaria bnh`;
    } else {
      document.title = `rose.ts — 3D Procedural ASCII Rose | by zakaria bnh`;
    }
  }

  public update(tel: FrameTelemetry, measuredFps: number, nowMs: number): void {
    this.elTime.textContent = `${tel.elapsedSec.toFixed(2)}s`;
    this.elBloom.textContent = `${tel.bloomPct.toFixed(1)}%`;

    // Format sway like 011.97°
    const swayFixed = tel.swayDeg.toFixed(2).padStart(6, '0');
    this.elSway.textContent = `${swayFixed}°`;

    this.elLetters.textContent = tel.renderedLetters.toLocaleString('en-US');

    const shownFps = this.locked30 ? 30 : Math.max(1, Math.round(measuredFps));
    this.elFps.textContent = `running • ${shownFps} fps`;

    // Refresh live code drawer at ~12 Hz when open so DOM stays silky fast
    if (this.codeOpen && nowMs - this.lastCodeUpdateMs > 85) {
      this.lastCodeUpdateMs = nowMs;
      this.elCodeContent.innerHTML = renderCodeSnippet(this.activeTab, tel);
    }
  }
}
