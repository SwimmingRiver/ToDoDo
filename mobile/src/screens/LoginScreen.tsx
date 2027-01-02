import { useEffect, useState } from "react";
import { Image, Platform, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import * as AppleAuthentication from "expo-apple-authentication";
import type { UserCredential } from "firebase/auth";
import { isAccountExistsError, isUserCancelledSignIn } from "@tododo/core/dist/auth/index.js";
import { signInWithGoogle } from "../auth/googleSignIn";
import { isAppleSignInAvailable, signInWithApple } from "../auth/appleSignIn";
import { consumeLinkedNotice } from "../auth/linkedNotice";
import { useConfirm } from "../shared/ui/confirm/ConfirmProvider";
import { colors } from "../theme/colors";
import { MIN_TOUCH_TARGET, spacing } from "../theme/spacing";
import { Text } from "../shared/ui/text/Text";

// 안드로이드 Apple 버튼용 로고(흰색). 경로는 Simple Icons(CC0)의 Apple 마크.
const AppleIcon = () => (
  <Svg width={18} height={18} viewBox="0 0 24 24">
    <Path
      fill="#FFFFFF"
      d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"
    />
  </Svg>
);

const GoogleIcon = () => (
  <Svg width={20} height={20} viewBox="0 0 48 48">
    <Path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <Path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <Path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <Path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </Svg>
);

const LINKED_NOTICE = "이제 Google·Apple 둘 다로 로그인할 수 있어요";
const ACCOUNT_EXISTS_MESSAGE = "이미 다른 방법으로 가입된 이메일이에요. 그 방법으로 로그인해 주세요.";
const GENERIC_ERROR_MESSAGE = "로그인하지 못했어요. 다시 시도해주세요.";
const APPLE_HINT = "이전에 Google로 가입했다면 Google로 로그인해 주세요.";
// "구글 로그인 = 메일·캘린더 접근" 오해를 푼다. 로그인은 기본 프로필만 받고, 캘린더 권한은
// 캘린더 연동을 켤 때 따로 묻는다. 웹과 같은 문구이고, 마지막 단어만 떨어지지 않게 문장 사이에서 나눈다.
const PRIVACY_NOTE = "로그인할 때는 이름과 이메일만 받아요.\n메일이나 캘린더는 보지 않아요.";
const TAGLINE = "오늘 할 일, 도도랑 가볍게 끝내요";
// 스플래시 그림(splash-icon.png)에서 부리 위 1px 선만 지운 로그인 전용 512px 사본.
// splash-icon.png는 app.json 스플래시가 쓰므로 따로 둔다.
const DODO_IMAGE = require("../../assets/login-dodo.png");
const DODO_SIZE = 124;

export const LoginScreen = () => {
  const confirm = useConfirm();
  const [error, setError] = useState<string | null>(null);
  // 어느 버튼으로 로그인 중인지 — 누른 버튼에만 "로그인 중..."을 보이고, 나머지는 비활성만 한다.
  const [loadingProvider, setLoadingProvider] = useState<"google" | "apple" | null>(null);
  const isLoading = loadingProvider !== null;
  const [appleAvailable, setAppleAvailable] = useState(false);

  useEffect(() => {
    let active = true;
    isAppleSignInAvailable()
      .then((available) => {
        if (active) setAppleAvailable(available);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // 오류 처리 규칙은 웹 로그인 화면과 같다.
  const login = async (provider: "google" | "apple", signIn: () => Promise<UserCredential>) => {
    // 네이티브 Apple 버튼엔 disabled가 없어 여기서 중복 실행을 막는다.
    if (isLoading) return;
    setError(null);
    setLoadingProvider(provider);
    try {
      const result = await signIn();
      // 이때 로그인 화면은 이미 사라졌을 수 있다. 창은 화면 밖 ConfirmProvider가 그린다.
      if (await consumeLinkedNotice(result.user)) confirm.show("로그인 방법 연결", LINKED_NOTICE);
    } catch (e) {
      const code = (e as { code?: unknown } | null)?.code;
      if (isUserCancelledSignIn(code)) {
        // 사용자가 창을 닫음 — 안내 불필요
      } else if (isAccountExistsError(code)) {
        setError(ACCOUNT_EXISTS_MESSAGE);
      } else {
        setError(GENERIC_ERROR_MESSAGE);
      }
    } finally {
      setLoadingProvider(null);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <View style={styles.content}>
        <View style={styles.hero}>
          <Image
            testID="login-dodo"
            source={DODO_IMAGE}
            style={styles.dodo}
            resizeMode="contain"
            accessible={false}
          />
          <Text style={styles.title} accessibilityRole="header">
            ToDoDo
          </Text>
          <Text style={styles.tagline}>{TAGLINE}</Text>
        </View>
        {error && (
          <View style={styles.errorPill}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}
        <View style={styles.buttons}>
          <Pressable
            onPress={() => login("google", signInWithGoogle)}
            disabled={isLoading}
            accessibilityRole="button"
            accessibilityLabel={loadingProvider === "google" ? "로그인 중..." : "Google로 로그인"}
            accessibilityState={{ disabled: isLoading }}
            style={({ pressed }) => [
              styles.googleButton,
              pressed && !isLoading && styles.googleButtonPressed,
              isLoading && styles.googleButtonDisabled,
            ]}
          >
            <GoogleIcon />
            <Text style={styles.googleButtonText}>
              {loadingProvider === "google" ? "로그인 중..." : "Google로 로그인"}
            </Text>
          </Pressable>
          {appleAvailable && Platform.OS !== "ios" && (
            // 안드로이드엔 네이티브 Apple 버튼이 없어 직접 그린다(웹 흐름, 설계 2026-12-12). 구글 버튼과 같은 크기.
            <Pressable
              testID="apple-login-android"
              onPress={() => login("apple", signInWithApple)}
              disabled={isLoading}
              accessibilityRole="button"
              accessibilityLabel={loadingProvider === "apple" ? "로그인 중..." : "Apple로 로그인"}
              accessibilityState={{ disabled: isLoading }}
              style={({ pressed }) => [
                styles.appleWebButton,
                pressed && !isLoading && styles.appleWebButtonPressed,
                isLoading && styles.googleButtonDisabled,
              ]}
            >
              <AppleIcon />
              <Text style={styles.appleWebButtonText}>{loadingProvider === "apple" ? "로그인 중..." : "Apple로 로그인"}</Text>
            </Pressable>
          )}
          {appleAvailable && Platform.OS === "ios" && (
            // 문구·로고·색은 iOS가 그린다(검정 바탕, 기기 언어로 "Apple로 로그인")
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
              cornerRadius={8}
              onPress={() => login("apple", signInWithApple)}
              style={[styles.appleButton, isLoading && styles.googleButtonDisabled]}
            />
          )}
        </View>
        <View style={styles.hints}>
          {appleAvailable && <Text style={styles.hint}>{APPLE_HINT}</Text>}
          <Text style={styles.hint}>{PRIVACY_NOTE}</Text>
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    // 스플래시 배경(#FFFFFF)과 같아 화면이 바뀌어도 도도만 남는 느낌을 준다.
    backgroundColor: colors.background.primary,
  },
  content: {
    width: "100%",
    maxWidth: 360,
    alignItems: "center",
    gap: spacing.xl,
    paddingHorizontal: spacing.xl,
  },
  hero: {
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  dodo: {
    width: DODO_SIZE,
    height: DODO_SIZE,
    marginBottom: spacing.xs,
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
    color: colors.text.primary,
  },
  tagline: {
    fontSize: 15,
    color: colors.text.secondary,
    textAlign: "center",
  },
  errorPill: {
    width: "100%",
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.danger.background,
    borderRadius: 6,
  },
  errorText: {
    fontSize: 14,
    color: colors.danger.text,
    textAlign: "center",
  },
  googleButton: {
    width: "100%",
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    paddingVertical: 12,
    paddingHorizontal: spacing.xl,
    backgroundColor: colors.background.primary,
    borderWidth: 1,
    borderColor: colors.border.secondary,
    borderRadius: 8,
  },
  googleButtonPressed: {
    backgroundColor: colors.background.secondary,
  },
  googleButtonDisabled: {
    opacity: 0.6,
  },
  buttons: {
    width: "100%",
    gap: spacing.md,
  },
  appleButton: {
    width: "100%",
    height: MIN_TOUCH_TARGET,
  },
  appleWebButton: {
    width: "100%",
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    paddingVertical: 12,
    paddingHorizontal: spacing.xl,
    backgroundColor: "#000000",
    borderRadius: 8,
  },
  appleWebButtonPressed: {
    opacity: 0.85,
  },
  appleWebButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "500",
  },
  hints: {
    width: "100%",
    gap: spacing.xs,
  },
  hint: {
    fontSize: 13,
    color: colors.text.secondary,
    textAlign: "center",
  },
  googleButtonText: {
    fontSize: 15,
    fontWeight: "500",
    color: colors.text.secondary,
  },
});
