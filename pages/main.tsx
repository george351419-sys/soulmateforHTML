import {createRoot} from 'react-dom/client';
import Home from '../app/page';
import '../app/globals.css';
import {initPwa} from './pwa';
createRoot(document.getElementById('root')!).render(<Home/>);
initPwa();
