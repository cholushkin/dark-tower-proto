import type {
  SpinLogBlockViewModel, WheelSectorViewModel, WheelWidgetActionHandler, WheelWidgetHandle, WheelWidgetViewModel,
} from './WheelWidget.types';
import './WheelWidget.css';

/**
 * Wheel of Fortune widget with the Spin Log below it — VIEW ONLY. It draws the week's wheel,
 * the week's days, the current clock, and the Spin lever. The wheel turns freely while the
 * phase is `flowing` and slows onto the landed sector when `spinId` changes. The controller
 * decides what a spin does.
 */

/** Free-spin speed in degrees per millisecond. */
const FREE_SPIN_SPEED = 0.72;
/** Matches the controller's landing phase so the log block appears as the wheel stops. */
const LANDING_MS = 1000;
const MIN_LANDING_DEGREES = 240;
const SIZE = 100;
const RADIUS = 46;

const crownIcon = '<svg class="ww-payday-icon" viewBox="0 0 24 20" aria-hidden="true"><path d="M3 5l5 4 4-7 4 7 5-4-2 10H5zM5 17h14v2H5z" fill="currentColor"/></svg>';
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
    const middle = (start + end) / 2;
    const [ix, iy] = polar(middle, RADIUS * 0.62);
    const iconSize = end - start < 40 ? 11 : 14;
    // Each icon is turned with its slice, so it stands upright whenever its slice is under the pointer.
    return `<g class="ww-slice"><title>${escapeHtml(`${sector.label} (${sector.chanceLabel}): ${sector.description}`)}</title>${path}
      <text x="${ix.toFixed(2)}" y="${iy.toFixed(2)}" transform="rotate(${middle.toFixed(2)} ${ix.toFixed(2)} ${iy.toFixed(2)})" font-size="${iconSize}" text-anchor="middle" dominant-baseline="central">${sector.icon}</text></g>`;
  }).join('');
  const dividers = sectors.length > 1 ? angles.map(([start]) => {
    const [x, y] = polar(start, RADIUS);
    return `<line x1="50" y1="50" x2="${x.toFixed(2)}" y2="${y.toFixed(2)}"/>`;
  }).join('') : '';
  return `${slices}<g class="ww-dividers">${dividers}</g>`;
}

function mod360(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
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
        <div class="ww-days" role="list" aria-label="Days of the week"></div>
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
  const days = host.querySelector<HTMLElement>('.ww-days')!;
  const log = host.querySelector<HTMLElement>('.ww-log')!;
  spinButton.addEventListener('click', () => onAction({ type: 'spin' }), { signal: abort.signal });

  let sectorsKey = '';
  let angles: Array<[number, number]> = [];
  let rotation = 0;
  let motion: 'rest' | 'free' | 'landing' = 'rest';
  let frame = 0;
  let lastSpinId: number | null = null;
  let renderedLogKey = '';

  function restAngleFor(index: number | null, jitter = 0): number {
    if (index === null || !angles[index]) return 0;
    const [start, end] = angles[index];
    return -((start + end) / 2 + jitter * (end - start) * 0.35);
  }

  function setRotation(degrees: number): void {
    rotation = degrees;
    rotor.style.transform = `rotate(${degrees}deg)`;
  }

  function stopMotion(): void {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  function spinFreely(): void {
    if (motion === 'free') return;
    stopMotion();
    motion = 'free';
    widget.classList.remove('is-pulling');
    void widget.offsetWidth;
    widget.classList.add('is-pulling');
    let last = performance.now();
    const step = (now: number): void => {
      setRotation(rotation + FREE_SPIN_SPEED * (now - last));
      last = now;
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  /** Slows from free-spin speed onto `target`; the ease exponent keeps the speed continuous. */
  function land(target: number): void {
    stopMotion();
    motion = 'landing';
    const from = rotation;
    let distance = mod360(target - from);
    while (distance < MIN_LANDING_DEGREES) distance += 360;
    const exponent = Math.max(1, FREE_SPIN_SPEED * LANDING_MS / distance);
    const startedAt = performance.now();
    const step = (now: number): void => {
      const t = Math.min(1, (now - startedAt) / LANDING_MS);
      setRotation(from + distance * (1 - (1 - t) ** exponent));
      if (t < 1) frame = requestAnimationFrame(step);
      else { frame = 0; motion = 'rest'; }
    };
    frame = requestAnimationFrame(step);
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
    days.replaceChildren(...model.days.map(day => {
      const cell = document.createElement('span');
      cell.className = `ww-day-cell${day.current ? ' is-current' : ''}${day.past ? ' is-past' : ''}${day.payday ? ' is-payday' : ''}`;
      cell.setAttribute('role', 'listitem');
      if (day.current) cell.setAttribute('aria-current', 'date');
      const name = day.payday ? `${day.name} — Payday` : day.name;
      cell.title = name;
      cell.setAttribute('aria-label', name);
      cell.innerHTML = day.payday ? crownIcon : '';
      cell.append(day.letter);
      return cell;
    }));
    clocks.replaceChildren(...model.clocks.map(clock => {
      const tile = document.createElement('span');
      tile.className = `ww-clock${clock.active ? ' is-active' : ''}`;
      tile.setAttribute('role', 'listitem');
      if (clock.active) tile.setAttribute('aria-current', 'time');
      tile.textContent = clock.label;
      return tile;
    }));

    const key = model.sectors.map(sector => `${sector.id}:${sector.weight}:${sector.color}`).join('|');
    if (key !== sectorsKey) {
      sectorsKey = key;
      angles = sliceAngles(model.sectors);
      rotor.innerHTML = wheelMarkup(model.sectors);
      if (motion === 'rest') setRotation(restAngleFor(model.restingSectorIndex));
    }

    if (lastSpinId === null) {
      lastSpinId = model.spinId;
      setRotation(restAngleFor(model.restingSectorIndex));
    } else if (model.spinId !== lastSpinId) {
      lastSpinId = model.spinId;
      land(restAngleFor(model.restingSectorIndex, Math.random() * 2 - 1));
    } else if (model.phase === 'flowing') {
      spinFreely();
    }

    widget.classList.toggle('is-spinning', model.phase !== 'idle');
    spinButton.disabled = !model.canSpin;
    spinButton.title = model.spinHint;
    spinButton.setAttribute('aria-label', model.canSpin ? `Spin the wheel. ${model.spinHint}` : model.spinHint);
    renderLog(model.log);
  }

  setModel(initial);
  return {
    setModel,
    destroy(): void {
      stopMotion();
      abort.abort();
      host.replaceChildren();
    },
  };
}
