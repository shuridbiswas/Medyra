import { type ReactNode } from "react";
import { Platform, Pressable, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { PRESS_SCALE, spring } from "../../theme";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type PressableScaleProps = Omit<PressableProps, "style" | "children"> & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** How far it shrinks. Lower it for a large surface -- a whole card at 0.97 looks like a bug. */
  scaleTo?: number;
  /** A light tap on press. Off for anything that fires repeatedly, like paging. */
  haptic?: boolean;
};

/**
 * A pressable that responds to the finger the way an iOS control does.
 *
 * The thing that makes a React Native app read as a website is not the colours -- it is that
 * nothing moves when you touch it. A native control acknowledges the finger before it does
 * anything else: it dips slightly, holds while you hold, and springs back when you let go.
 * A background-colour swap is a hover state, which is a mouse idea.
 *
 * Why it is built this way:
 *
 * - **The animation runs on the UI thread.** `useAnimatedStyle` with shared values keeps the
 *   dip off the JS thread, so it still happens on the frame you touched the screen even while
 *   a feed page is being parsed. Driving this from React state would drop exactly the frames
 *   that matter.
 * - **Press and release use different springs.** Going down is critically damped: a press
 *   should not wobble. Coming back has a trace of overshoot, which is what makes a control
 *   feel sprung rather than switched.
 * - **It is interruptible.** Shared values are retargeted, not restarted, so tapping again
 *   mid-release springs from wherever it is rather than jumping to 1 first.
 * - **Reduced motion keeps the feedback.** With Reduce Motion on, the scale is dropped but the
 *   opacity change stays. Removing feedback entirely is not an accessibility win: the member
 *   still needs to know the tap registered.
 * - **Haptics are iOS-only and opt-out.** Android's vibration for this is coarser, and a
 *   control that fires repeatedly should not buzz each time.
 *
 * Accessibility is unchanged from `Pressable`: pass `accessibilityRole` and a label as usual.
 */
export function PressableScale({
  children,
  style,
  scaleTo = PRESS_SCALE,
  haptic = true,
  onPressIn,
  onPressOut,
  disabled,
  ...rest
}: PressableScaleProps) {
  const held = useSharedValue(0);
  const reduced = useReducedMotion();

  const animated = useAnimatedStyle(() => ({
    transform: reduced ? [] : [{ scale: 1 - held.value * (1 - scaleTo) }],
    opacity: 1 - held.value * 0.12,
  }));

  return (
    <AnimatedPressable
      disabled={disabled}
      onPressIn={(event) => {
        held.value = withSpring(1, spring.press);
        if (haptic && Platform.OS === "ios") {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        held.value = withSpring(0, spring.release);
        onPressOut?.(event);
      }}
      style={[style, animated]}
      {...rest}
    >
      {children}
    </AnimatedPressable>
  );
}
