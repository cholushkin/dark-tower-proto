import { actionButton, artPanel, createPopupFrame, element } from '../../components/PopupFrame/PopupFrame';
import '../../components/PopupFrame/PopupFrame.css';
import { asset } from '../assets';
import './StartupView.css';

export function mountStartupView(host: HTMLElement, onAction: (action: 'load' | 'new') => void): void {
  const screen = element('main', 'dt-startup');
  const frame = createPopupFrame({ title: 'Dark Tower', modifier: 'startup' });
  const replacementNote = element('p', 'dt-ending-message', 'Starting a new game replaces your saved progress.');
  replacementNote.id = 'startup-replacement-note';
  frame.body.append(artPanel(asset('victory-tower.webp'), '', 'startup'), replacementNote);

  const loadButton = actionButton('Load Game', 'gold', () => onAction('load'));
  const newButton = actionButton('New Game', 'outline', () => onAction('new'));
  newButton.setAttribute('aria-describedby', replacementNote.id);
  frame.footer.append(loadButton, newButton);
  screen.append(frame.root);
  host.replaceChildren(screen);
  loadButton.focus();
}
