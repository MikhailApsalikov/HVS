export class TooltipManager {
  private static _instance: TooltipManager | null = null;
  private readonly _el: HTMLElement;
  private currentAnchor: HTMLElement | null = null;
  private currentHtml = '';
  private liveContent: (() => string) | null = null;

  private constructor() {
    this._el = document.createElement('div');
    this._el.className = 'game-tooltip';
    document.body.appendChild(this._el);
  }

  public static getInstance(): TooltipManager {
    if (!TooltipManager._instance) {
      TooltipManager._instance = new TooltipManager();
    }
    return TooltipManager._instance;
  }

  public show(anchor: HTMLElement, html: string): void {
    this.liveContent = null;
    this.render(anchor, html);
  }

  public bindLive(anchor: HTMLElement, content: () => string): void {
    const show = () => {
      const html = content();
      if (!html) return;
      this.show(anchor, html);
      this.liveContent = content;
    };
    anchor.addEventListener('mouseenter', show);
    anchor.addEventListener('focus', show);
    anchor.addEventListener('mouseleave', () => this.hide(anchor));
    anchor.addEventListener('blur', () => this.hide(anchor));
  }

  public refresh(): void {
    if (!this.currentAnchor || !this.liveContent) return;
    const html = this.currentAnchor.hidden ? '' : this.liveContent();
    if (!html) this.hide();
    else if (html !== this.currentHtml) this.render(this.currentAnchor, html);
  }

  private render(anchor: HTMLElement, html: string): void {
    this.currentAnchor = anchor;
    this.currentHtml = html;
    this._el.innerHTML = html;
    this._el.classList.add('game-tooltip--visible');

    const rect = anchor.getBoundingClientRect();
    const tipWidth = this._el.offsetWidth;
    const tipHeight = this._el.offsetHeight;

    let left = rect.left - tipWidth - 8;
    let top = rect.top;

    if (left < 4) {
      left = rect.right + 8;
    }
    left = Math.max(4, Math.min(left, window.innerWidth - tipWidth - 4));

    if (top + tipHeight > window.innerHeight - 4) {
      top = window.innerHeight - tipHeight - 4;
    }
    if (top < 4) {
      top = 4;
    }

    this._el.style.left = `${left}px`;
    this._el.style.top = `${top}px`;
  }

  public isShowing(anchor: HTMLElement): boolean {
    return this.currentAnchor === anchor;
  }

  public hide(anchor?: HTMLElement): void {
    if (anchor && !this.isShowing(anchor)) return;
    this._el.classList.remove('game-tooltip--visible');
    this.currentAnchor = null;
    this.liveContent = null;
  }
}
