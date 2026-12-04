import type {
  SpinLogBlockViewModel, WheelSectorViewModel, WheelWidgetActionHandler, WheelWidgetHandle, WheelWidgetViewModel,
} from './WheelWidget.types';
import './WheelWidget.css';

/**
 * Wheel of Fortune widget with the Spin Log below it — VIEW ONLY. It draws the week's wheel,
 * the current day and clock, and the Spin lever, and animates the wheel to the landed sector
 * whenever `spinId` changes. The controller decides what a spin does.
 */

const SPIN_TURNS = 4;
const SIZE = 100;
const RADIUS = 46;

const calendarIcon = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="5" width="14" height="12" rx="1.5"/><path d="M6 3v4M14 3v4M3 9h14"/></svg>';

function polar(angleDeg: number, radius: number): [number, number] {
  const radians = (angleDeg - 90) * Math.PI / 180;
  return [SIZE / 2 + radius * Math.cos(radians), SIZE / 2 + radius * Math.sin(radians)];
}

/** Start/end angles of each slice, clockwise from the top, sized by weight. */
function sliceAngles(sectors: readonly WheelSectorViewModel[]): Array<[number, number]> {
  const total = sectors.reduce((sum, sector) => sum + Math.max(0, sector.weight), 0) || 1;
  let start = 0;
  return sectors.map(sector => {
    const sweep = Math.max(0, sector.weight) / total * 360;
    const range: [number, number] = [start, start + sweep];
    start += sweep;
    return range;
  });
}

function wheelMarkup(sectors: readonly WheelSectorViewModel[]): string {
  const angles = sliceAngles(sectors);
  const slices = sectors.map((sector, index) => {
    const [start, end] = angles[index];
    const [x1, y1] = polar(start, RADIUS);
    const [x2, y2] = polar(end, RADIUS);
    const large = end - start > 180 ? 1 : 0;
    const path = sectors.length === 1
      ? `<circle cx="50" cy="50" r="${RADIUS}" fill="${sector.color}"/>`
      : `<path d="M50 50L${x1.toFixed(2)} ${y1.toFixed(2)}A${RADIUS} ${RADIUS} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}Z" fill="${sector.color}"/>`;
    const [ix, iy] = polar((start + end) / 2, RADIUS * 0.62);
    const iconSize = end - start < 40 ? 11 : 14;
    return `<g class="ww-slice"><title>${escapeHtml(`${sector.label} (${sector.chanceLabel}): ${sector.description}`)}</title>${path}
      <text x="${ix.toFixed(2)}" y="${iy.toFixed(2)}" font-size="${iconSize}" text-anchor="middle" dominant-baseline="central">${sector.icon}</text></g>`;
  }).join('');
  const dividers = sectors.length > 1 ? angles.map(([start]) => {
    const [x, y] = polar(start, RADIUS);
    return `<line x1="50" y1="50" x2="${x.toFixed(2)}" y2="${y.toFixed(2)}"/>`;
  }).join('') : '';
  return `${slices}<g class="ww-dividers">${dividers}</g>`;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}

export function mountWheelWidget(host: HTMLElement, initial: Readonly<WheelWidgetViewModel>, onAction: WheelWidgetActionHandler = () => {}): WheelWidgetHandle {
  const abort = new AbortController();
  host.innerHTML = `
    <section class="ww-widget" aria-label="Wheel of Fortune">
      <div class="ww-wheel">
        <svg class="ww-wheel-svg" viewBox="0 0 ${SIZE} ${SIZE}" role="img" aria-label="This week's Wheel of Fortune">
          <circle cx="50" cy="50" r="49" class="ww-rim"/>
          <g class="ww-rotor"></g>
          <circle cx="50" cy="50" r="7" class="ww-hub"/>
        </svg>
        <span class="ww-pointer" aria-hidden="true"></span>
      </div>
      <div class="ww-info">
        <div class="ww-week">${calendarIcon}<span data-role="week"></span></div>
        <div class="ww-day" data-role="day"></div>
      </div>
      <div class="ww-clocks" role="list" aria-label="Clocks of the day"></div>
      <div class="ww-lever">
        <span class="ww-lever-arm" aria-hidden="true"><span class="ww-lever-knob"></span></span>
        <button class="ww-spin" type="button" aria-keyshortcuts="Space">Spin</button>
      </div>
    </section>
    <section class="ww-log" aria-label="Spin Log" aria-live="polite" tabindex="0"></section>`;

  const widget = host.querySelector<HTMLElement>('.ww-widget')!;
  const rotor = host.querySelector<SVGGElement>('.ww-rotor')!;
  const spinButton = host.querySelector<HTMLButtonElement>('.ww-spin')!;
  const clocks = host.querySelector<HTMLElement>('.ww-clocks')!;
  const log = host.querySelector<HTMLElement>('.ww-log')!;
  spinButton.addEventListener('click', () => onAction({ type: 'spin' }), { signal: abort.signal });

  let sectorsKey = '';
  let angles: Array<[number, number]> = [];
  let rotation = 0;
  let lastSpinId: number | null = null;
  let renderedLogKey = '';

  function restAngleFor(index: number | null, jitter = 0): number {
    if (index === null || !angles[index]) return 0;
    const [start, end] = angles[index];
    return -((start + end) / 2 + jitter * (end - start) * 0.35);
  }

  function setRotation(degrees: number, animate: boolean): void {
    rotation = degrees;
    rotor.style.transition = animate ? '' : 'none';
    rotor.style.transform = `rotate(${degrees}deg)`;
  }

  function renderLog(blocks: readonly SpinLogBlockViewModel[]): void {
    const key = blocks.length ? `${blocks[0].id}:${blocks[blocks.length - 1].id}:${blocks.length}` : '';
    if (key === renderedLogKey) return;
    const stickToBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40 || renderedLogKey === '';
    renderedLogKey = key;
    log.replaceChildren(...(blocks.length ? blocks.map(block => {
      const entry = document.createElement('article');
      entry.className = `ww-log-entry ww-log-entry--tone${block.tone}`;
      const heading = document.createElement('h3');
      heading.textContent = block.heading;
      entry.append(heading, ...block.lines.map(line => {
        const p = document.createElement('p');
        p.textContent = line;
        return p;
      }));
      return entry;
    }) : [Object.assign(document.createElement('p'), { className: 'ww-log-empty', textContent: 'Spin the wheel to begin. Each spin moves time forward one clock.' })]));
    if (stickToBottom) log.scrollTop = log.scrollHeight;
  }

  function setModel(model: Readonly<WheelWidgetViewModel>): void {
    host.querySelector<HTMLElement>('[data-role="week"]')!.textContent = model.weekLabel;
    host.querySelector<HTMLElement>('[data-role="day"]')!.textContent = model.dayLabel;
    clocks.replaceChildren(...model.clocks.map(clock => {
      const tile = document.createElement('span');
      tile.className = `ww-clock${clock.active ? ' is-active' : ''}`;
      tile.setAttribute('role', 'listitem');
      if (clock.active) tile.setAttribute('aria-current', 'time');
      tile.innerHTML = `<span class="ww-clock-icon" aria-hidden="true">${clock.icon}</span><span class="ww-clock-label"></span>`;
      tile.querySelector('.ww-clock-label')!.textContent = clock.label;
      return tile;
    }));

    const key = model.sectors.map(sector => `${sector.id}:${sector.weight}:${sector.color}`).join('|');
    if (key !== sectorsKey) {
      sectorsKey = key;
      angles = sliceAngles(model.sectors);
      rotor.innerHTML = wheelMarkup(model.sectors);
      if (!model.spinning) setRotation(restAngleFor(model.restingSectorIndex), false);
    }

    if (lastSpinId === null) {
      lastSpinId = model.spinId;
      setRotation(restAngleFor(model.restingSectorIndex), false);
    } else if (model.spinId !== lastSpinId) {
      lastSpinId = model.spinId;
      const target = restAngleFor(model.restingSectorIndex, Math.random() * 2 - 1);
      const base = rotation - (((rotation % 360) + 360) % 360);
      let next = base + (((target % 360) + 360) % 360) + 360 * SPIN_TURNS;
      if (next - rotation < 360 * SPIN_TURNS) next += 360;
      setRotation(next, true);
      widget.classList.remove('is-pulling');
      void widget.offsetWidth;
      widget.classList.add('is-pulling');
    }

    widget.classList.toggle('is-spinning', model.spinning);
    spinButton.disabled = !model.canSpin;
    spinButton.title = model.spinHint;
    spinButton.setAttribute('aria-label', model.canSpin ? `Spin the wheel. ${model.spinHint}` : model.spinHint);
    renderLog(model.log);
  }

  setModel(initial);
  return {
    setModel,
    destroy(): void {
      abort.abort();
      host.replaceChildren();
    },
  };
}
