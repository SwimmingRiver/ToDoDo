import { registerRootComponent } from 'expo';

import App from './App';
import { registerBackgroundMessageHandler } from './src/reminders/push/backgroundHandler';

// 백그라운드 FCM 메시지 핸들러는 앱 등록 전에 둔다(헤드리스 실행에서도 불리도록).
registerBackgroundMessageHandler();

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
