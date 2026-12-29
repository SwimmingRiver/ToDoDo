// react-native-safe-area-context는 실제 네이티브 SafeAreaProvider 없이는 인셋을 읽을 수
// 없어 테스트 환경에서 "No safe area value available" 경고/오류가 난다. 라이브러리가 공식
// 제공하는 테스트 목(mock)으로 전역 치환한다 — setupFiles는 각 테스트 파일의 모듈 그래프가
// 구성되기 전에 실행되므로, 여기서 부르는 jest.mock은 모든 테스트 파일에 적용된다.
jest.mock("react-native-safe-area-context", () => {
  // mock.tsx는 `export default {...}` 형태라 require()로 그대로 가져오면
  // { __esModule: true, default: {...} } 모양이 된다. 그대로 jest.mock 팩토리가
  // 반환하면 `import { SafeAreaView } from "..."` 같은 named import가 undefined가
  // 되므로, default 내용을 모듈 exports 자체로 펼쳐준다.
  const mock = require("react-native-safe-area-context/jest/mock");
  return mock.default ?? mock;
});

// @sentry/react-native는 네이티브 모듈이라 jest에서 그대로 불러오면 초기화가 실패한다.
// 앱 코드가 쓰는 API만 전역 목으로 둔다. 테스트는 jest.requireMock("@sentry/react-native")로 꺼내 단언한다.
jest.mock("@sentry/react-native", () => ({
  init: jest.fn(),
  captureException: jest.fn(),
  setUser: jest.fn(),
  setTags: jest.fn(),
  addBreadcrumb: jest.fn(),
  wrap: (component) => component,
}));

// expo-updates는 실행 중인 업데이트 정보를 네이티브에서 읽는다. 테스트 기본값은 "빌드에 든 원본".
// __esModule이 없으면 `import * as`가 값을 복사해 가서, 테스트에서 바꾼 값이 앱 코드에 보이지 않는다.
jest.mock("expo-updates", () => ({ __esModule: true, isEmbeddedLaunch: true, updateId: null, channel: null }));

// @react-native-firebase/*는 네이티브 모듈이라 jest에서 그대로 불러오면 초기화가 실패한다.
// 앱 코드가 쓰는 modular API만 전역 목으로 둔다. 테스트는 jest.requireMock("@react-native-firebase/messaging")로 꺼내 단언한다.
jest.mock("@react-native-firebase/app", () => ({
  getApp: jest.fn(() => ({})),
}));

jest.mock("@react-native-firebase/messaging", () => ({
  AuthorizationStatus: {
    NOT_DETERMINED: -1,
    DENIED: 0,
    AUTHORIZED: 1,
    PROVISIONAL: 2,
    EPHEMERAL: 3,
  },
  getMessaging: jest.fn(() => ({})),
  getToken: jest.fn(() => Promise.resolve("test-fcm-token")),
  deleteToken: jest.fn(() => Promise.resolve()),
  onTokenRefresh: jest.fn(() => jest.fn()),
  onMessage: jest.fn(() => jest.fn()),
  onNotificationOpenedApp: jest.fn(() => jest.fn()),
  getInitialNotification: jest.fn(() => Promise.resolve(null)),
  setBackgroundMessageHandler: jest.fn(),
  requestPermission: jest.fn(() => Promise.resolve(1)),
  hasPermission: jest.fn(() => Promise.resolve(-1)),
}));
