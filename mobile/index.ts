// Must load first: crypto.getRandomValues / randomUUID / subtle for Privy and viem.
import '@privy-io/expo/polyfills';
import { registerRootComponent } from 'expo';

import App from './App';

registerRootComponent(App);
