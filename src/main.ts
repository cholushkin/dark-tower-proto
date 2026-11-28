import { loadGame } from './systems/save';
import { App } from './ui/App';
import { mountStartupView } from './ui/screens/startup/StartupView';
import './ui/theme/tokens.css';

const root = document.getElementById('app')!;
const savedGame = loadGame();

if (savedGame) {
  mountStartupView(root, action => {
    new App(root, action === 'load' ? savedGame : undefined);
  });
} else {
  new App(root);
}
