import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import type { RoleThemeKey } from "../../../packages/shared/src/demo";
import { useRoleKey } from "./theme";

/**
 * Floating study stickers for headers and welcome cards. Decorative only (hidden from
 * accessibility, no touches). Motion runs only while useEducationMotion() is true, so it
 * stops for the OS reduce-motion setting and whenever the app is not active.
 * Administrators get quiet geometry; students get lively stickers.
 */
type Sticker = { glyph?: string; ring?: boolean; dot?: boolean; x: `${number}%`; y: `${number}%`; size: number; drift: number; spin: number; period: number; delay: number };
const sets: Record<RoleThemeKey, Sticker[]> = {
  student: [
    { glyph: "📚", x: "70%", y: "8%", size: 30, drift: 10, spin: 10, period: 2600, delay: 0 },
    { glyph: "✏️", x: "86%", y: "52%", size: 24, drift: 8, spin: 18, period: 2200, delay: 300 },
    { glyph: "⭐", x: "58%", y: "62%", size: 18, drift: 12, spin: 25, period: 1900, delay: 600 },
    { glyph: "⚛️", x: "90%", y: "6%", size: 20, drift: 6, spin: 40, period: 3200, delay: 200 },
    { glyph: "📐", x: "48%", y: "14%", size: 18, drift: 9, spin: 14, period: 2800, delay: 900 },
    { dot: true, x: "78%", y: "80%", size: 10, drift: 10, spin: 0, period: 1700, delay: 400 },
  ],
  parent: [
    { glyph: "💚", x: "78%", y: "12%", size: 24, drift: 6, spin: 6, period: 3400, delay: 0 },
    { glyph: "📖", x: "88%", y: "56%", size: 22, drift: 5, spin: 6, period: 3800, delay: 500 },
    { glyph: "⭐", x: "62%", y: "60%", size: 16, drift: 6, spin: 10, period: 3000, delay: 900 },
    { ring: true, x: "56%", y: "8%", size: 22, drift: 5, spin: 0, period: 3600, delay: 300 },
  ],
  teacher: [
    { glyph: "π", x: "74%", y: "10%", size: 24, drift: 8, spin: 8, period: 3000, delay: 0 },
    { glyph: "🧪", x: "88%", y: "52%", size: 22, drift: 7, spin: 10, period: 2800, delay: 400 },
    { glyph: "√", x: "60%", y: "58%", size: 22, drift: 9, spin: 6, period: 3300, delay: 700 },
    { glyph: "✏️", x: "92%", y: "8%", size: 18, drift: 6, spin: 14, period: 2600, delay: 200 },
    { dot: true, x: "52%", y: "20%", size: 9, drift: 8, spin: 0, period: 2400, delay: 500 },
  ],
  school: [
    { ring: true, x: "80%", y: "14%", size: 34, drift: 4, spin: 0, period: 4200, delay: 0 },
    { dot: true, x: "90%", y: "62%", size: 10, drift: 5, spin: 0, period: 3600, delay: 300 },
    { glyph: "🏫", x: "66%", y: "54%", size: 20, drift: 4, spin: 4, period: 4400, delay: 600 },
  ],
  platform: [
    { ring: true, x: "82%", y: "12%", size: 36, drift: 4, spin: 0, period: 4400, delay: 0 },
    { ring: true, x: "64%", y: "58%", size: 18, drift: 5, spin: 0, period: 3800, delay: 500 },
    { dot: true, x: "92%", y: "64%", size: 9, drift: 5, spin: 0, period: 3400, delay: 200 },
  ],
};

function Floater({ s, enabled }: { s: Sticker; enabled: boolean }) {
  const t = useSharedValue(0);
  const pop = useSharedValue(enabled ? 0 : 1);
  useEffect(() => {
    if (!enabled) { cancelAnimation(t); cancelAnimation(pop); t.value = 0; pop.value = 1; return; }
    pop.value = withDelay(s.delay, withTiming(1, { duration: 520, easing: Easing.out(Easing.back(2)) }));
    t.value = withDelay(s.delay, withRepeat(withSequence(
      withTiming(1, { duration: s.period, easing: Easing.inOut(Easing.sin) }),
      withTiming(0, { duration: s.period, easing: Easing.inOut(Easing.sin) }),
    ), -1));
    return () => { cancelAnimation(t); cancelAnimation(pop); };
  }, [enabled, pop, s.delay, s.period, t]);
  const style = useAnimatedStyle(() => ({
    opacity: pop.value,
    transform: [
      { translateY: (t.value - .5) * s.drift * 2 },
      { rotate: `${(t.value - .5) * s.spin}deg` },
      { scale: .4 + pop.value * .6 },
    ],
  }));
  return <Animated.View style={[{ position: "absolute", start: s.x, top: s.y, width: s.size * 1.4, height: s.size * 1.4, alignItems: "center", justifyContent: "center" }, style]}>
    {s.glyph ? <Text allowFontScaling={false} style={{ fontSize: s.size, lineHeight: s.size * 1.3, color: "#FFFFFF", fontWeight: "800", textShadowColor: "rgba(0,0,0,0.18)", textShadowRadius: 6, textShadowOffset: { width: 0, height: 3 } }}>{s.glyph}</Text>
      : s.ring ? <View style={{ width: s.size, height: s.size, borderRadius: s.size / 2, borderWidth: 2, borderColor: "rgba(255,255,255,0.45)" }} />
        : <View style={{ width: s.size, height: s.size, borderRadius: s.size / 2, backgroundColor: "rgba(255,255,255,0.7)" }} />}
  </Animated.View>;
}

/** Pass `enabled` from useEducationMotion() (kept as a prop to avoid an import cycle). */
export function FloatingStickers({ enabled, dense = false }: { enabled: boolean; dense?: boolean }) {
  const key = useRoleKey();
  const items = dense ? sets[key] : sets[key].slice(0, 3);
  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
    {items.map((s, i) => <Floater key={key + i} s={s} enabled={enabled} />)}
  </View>;
}
