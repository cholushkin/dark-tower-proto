import { actionButton, createPopupFrame, element } from '../../components/PopupFrame/PopupFrame';
import type { InterrogationResultViewModel } from './InterrogationResultAdapter';
import '../../components/PopupFrame/PopupFrame.css';
import './InterrogationResultView.css';

export function mountInterrogationResultView(host: HTMLElement, model: Readonly<InterrogationResultViewModel>, onClose: () => void) {
  const returnFocus = document.activeElement;
  const frame = createPopupFrame({ title: model.title, modifier: 'interrogation', onClose });
  frame.body.append(element('p', 'dt-ending-message', model.message));
  if (model.reward) {
    const card = element('article', 'dt-interrogation-reward');
    card.append(element('strong', '', model.reward.name), element('p', '', model.reward.description), element('small', '', `Build in ${model.reward.room}`));
    frame.body.append(card);
  }
  if (model.gold !== undefined) frame.body.append(element('strong', 'dt-interrogation-gold', `+${model.gold} gold`));
  const dismiss = actionButton('Continue', 'gold', onClose);
  frame.footer.append(dismiss);
  frame.root.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); onClose(); }
    if (event.key === 'Tab') {
      event.preventDefault();
      (document.activeElement === dismiss ? frame.close : dismiss)?.focus();
    }
  });
  host.replaceChildren(frame.root);
  dismiss.focus();
  return { destroy() {
    frame.root.remove();
    if (returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus();
  } };
}
